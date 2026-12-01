using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using Microsoft.Win32;

internal static class WindowsPresence
{
    private const ulong MiB = 1024 * 1024;
    private const int PollMilliseconds = 5000;
    private static readonly string Home = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

    public sealed class Settings
    {
        public string endpoint { get; set; }
        public string deviceId { get; set; }
        public int pauseBelowMiB { get; set; }
        public int resumeAboveMiB { get; set; }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MemoryStatus
    {
        public uint Length, Load;
        public ulong Total, Available, PageFile, PageFileAvailable, Virtual, VirtualAvailable, Extended;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct PowerStatus
    {
        public byte AcLineStatus, BatteryFlag, BatteryPercent, SystemStatusFlag;
        public uint BatteryLife, BatteryFullLife;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct InputStatus
    {
        public uint Size, Time;
    }

    [DllImport("kernel32.dll")]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);
    [DllImport("kernel32.dll")]
    private static extern IntPtr CreateMemoryResourceNotification(int type);
    [DllImport("kernel32.dll")]
    private static extern bool QueryMemoryResourceNotification(IntPtr handle, out bool low);
    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll")]
    private static extern bool SetPriorityClass(IntPtr process, uint priorityClass);
    [DllImport("kernel32.dll")]
    private static extern bool GetSystemPowerStatus(out PowerStatus status);
    [DllImport("kernel32.dll")]
    private static extern bool GetSystemTimes(out ulong idle, out ulong kernel, out ulong user);
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")]
    private static extern bool GetLastInputInfo(ref InputStatus input);
    [DllImport("psapi.dll")]
    private static extern bool EmptyWorkingSet(IntPtr process);

    [MTAThread]
    private static int Main(string[] args)
    {
        try
        {
            if (args.Length == 1 && args[0] == "--check")
            {
                Console.WriteLine(Json.Serialize(SampleDevice()));
                Console.WriteLine("C drive readable: " + new DriveInfo("C").IsReady);
                return 0;
            }

            using (var self = Process.GetCurrentProcess())
            {
                if (!SetPriorityClass(self.Handle, 0x00100000))
                    self.PriorityClass = ProcessPriorityClass.BelowNormal;
                if (args.Length == 2 && args[0] == "--worker")
                    RunWorker(int.Parse(args[1]));
                else
                    Supervise(self);
            }
            return 0;
        }
        catch (Exception error)
        {
            WriteState("error", error.GetType().Name);
            return 1;
        }
    }

    private static Settings ReadSettings()
    {
        var settings = Json.Deserialize<Settings>(File.ReadAllText(Path.Combine(Home, "settings.json")));
        if (settings == null || settings.pauseBelowMiB < 256 || settings.resumeAboveMiB <= settings.pauseBelowMiB)
            throw new InvalidDataException("Invalid memory limits");
        return settings;
    }

    private static void Supervise(Process self)
    {
        bool acquired;
        using (var mutex = new Mutex(true, @"Local\XiGuaWindowsPresence-" + Home.GetHashCode(), out acquired))
        {
            if (!acquired)
                return;
            var settings = ReadSettings();
            var notification = CreateMemoryResourceNotification(0);
            Process worker = null;
            bool paused = false;
            string previousState = null;
            try
            {
                while (true)
                {
                    var memory = new MemoryStatus { Length = (uint)Marshal.SizeOf(typeof(MemoryStatus)) };
                    bool low;
                    bool windowsLow = notification != IntPtr.Zero &&
                        QueryMemoryResourceNotification(notification, out low) && low;
                    bool readable = GlobalMemoryStatusEx(ref memory);
                    paused = !readable || windowsLow ||
                        memory.Available < (ulong)(paused ? settings.resumeAboveMiB : settings.pauseBelowMiB) * MiB;
                    string state;
                    if (paused || File.Exists(Path.Combine(Home, "pause.flag")))
                    {
                        StopWorker(ref worker);
                        state = paused ? "paused-memory" : "paused-manual";
                    }
                    else
                    {
                        if (worker == null || worker.HasExited)
                        {
                            StopWorker(ref worker);
                            worker = Process.Start(new ProcessStartInfo(self.MainModule.FileName, "--worker " + self.Id)
                            { UseShellExecute = false, CreateNoWindow = true });
                        }
                        state = "running";
                    }

                    if (state != previousState)
                    {
                        WriteState(state, worker == null ? null : worker.Id.ToString());
                        previousState = state;
                        if (paused)
                            EmptyWorkingSet(self.Handle);
                    }
                    Thread.Sleep(PollMilliseconds);
                }
            }
            finally
            {
                StopWorker(ref worker);
                if (notification != IntPtr.Zero)
                    CloseHandle(notification);
            }
        }
    }

    private static void StopWorker(ref Process worker)
    {
        if (worker == null)
            return;
        try
        {
            if (!worker.HasExited)
            {
                worker.Kill();
                worker.WaitForExit(2500);
            }
        }
        catch (InvalidOperationException) { }
        finally
        {
            worker.Dispose();
            worker = null;
        }
    }

    private static void RunWorker(int supervisor)
    {
        using (var owner = Process.GetProcessById(supervisor))
        {
            var settings = ReadSettings();
            Uri endpoint;
            if (!Uri.TryCreate(settings.endpoint, UriKind.Absolute, out endpoint) ||
                !endpoint.Host.EndsWith(".ts.net", StringComparison.OrdinalIgnoreCase) ||
                endpoint.Scheme != "https" || endpoint.AbsolutePath != "/api/v2/ingest" ||
                endpoint.UserInfo.Length != 0 || endpoint.Query.Length != 0 || endpoint.Fragment.Length != 0 ||
                !Regex.IsMatch(settings.deviceId ?? "", @"\A[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}\z"))
                throw new InvalidDataException("Invalid private ingestion endpoint or device ID");

            string token = File.ReadAllText(Path.Combine(Home, "upload.key")).Trim();
            if (!Regex.IsMatch(token, @"\A[A-Za-z0-9_-]{32,128}\z"))
                throw new InvalidDataException("Invalid device key");
            var gamesPath = Path.Combine(Home, "games.json");
            var games = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (File.Exists(gamesPath))
            {
                foreach (var entry in Json.Deserialize<Dictionary<string, string>>(File.ReadAllText(gamesPath)))
                    games[entry.Key] = entry.Value;
            }
            string session = Guid.NewGuid().ToString("N");
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            long sequence = 0;
            int delay = 0;
            var usage = new UsageSampler();
            while (!owner.WaitForExit(delay))
            {
                delay = 20000;
                var stamp = DateTime.UtcNow.ToString("o");
                var device = SampleDevice();
                string program = ForegroundProgram();
                string game = CurrentGame(games, program);
                device["usage"] = usage.Sample();
                if (game.Length > 0)
                    device["idle"] = false;
                var events = new object[]
                {
                    MakeEvent(++sequence, "device.status", stamp, device),
                    MakeEvent(++sequence, "window.activity", stamp, new { app = game, program })
                };
                var packet = new
                {
                    protocol_version = 2, device = new { id = settings.deviceId },
                    session = new { id = session }, sent_at = stamp,
                    policy = new { privacy_mode = false }, events = events
                };
                string result = Send(endpoint, token, packet);
                WriteJson("report.json", new { at = stamp, result = result, gameDetected = game.Length > 0 });
                if (result != "accepted")
                    delay = 60000;
            }
        }
    }

    private static Dictionary<string, object> SampleDevice()
    {
        var result = new Dictionary<string, object>();
        var input = new InputStatus { Size = (uint)Marshal.SizeOf(typeof(InputStatus)) };
        if (GetLastInputInfo(ref input))
            result["idle"] = unchecked((uint)Environment.TickCount - input.Time) >= 300000;
        PowerStatus power;
        if (GetSystemPowerStatus(out power) && power.BatteryPercent <= 100 && (power.BatteryFlag & 128) == 0)
            result["battery"] = new { level = power.BatteryPercent, charging = (power.BatteryFlag & 8) != 0 };
        return result;
    }

    private sealed class UsageSampler
    {
        private ulong previousIdle;
        private ulong previousTotal;

        public Dictionary<string, int> Sample()
        {
            var values = new Dictionary<string, int>();
            var memory = new MemoryStatus { Length = (uint)Marshal.SizeOf(typeof(MemoryStatus)) };
            if (GlobalMemoryStatusEx(ref memory) && memory.Total > 0 && memory.Available <= memory.Total)
                values["memoryPct"] = (int)Math.Round(100.0 * (memory.Total - memory.Available) / memory.Total);

            ulong idle, kernel, user;
            if (GetSystemTimes(out idle, out kernel, out user))
            {
                // Windows includes idle time in the kernel counter.
                ulong total = kernel + user;
                if (previousTotal > 0 && total > previousTotal && idle >= previousIdle)
                {
                    ulong elapsed = total - previousTotal;
                    ulong idleElapsed = idle - previousIdle;
                    if (idleElapsed <= elapsed)
                        values["cpuPct"] = (int)Math.Round(100.0 * (elapsed - idleElapsed) / elapsed);
                }
                previousTotal = total;
                previousIdle = idle;
            }
            return values;
        }
    }

    private static string ForegroundProgram()
    {
        IntPtr window = GetForegroundWindow();
        uint pid;
        if (window == IntPtr.Zero || GetWindowThreadProcessId(window, out pid) == 0 || pid == 0)
            return "";
        try
        {
            using (var foreground = Process.GetProcessById((int)pid))
                return foreground.ProcessName;
        }
        catch (ArgumentException) { }
        catch (InvalidOperationException) { }
        catch (System.ComponentModel.Win32Exception) { }
        return "";
    }

    private static string CurrentGame(Dictionary<string, string> games, string program)
    {
        string game;
        if (games.TryGetValue(program, out game) && !String.IsNullOrWhiteSpace(game))
            return game.Trim();

        var steam = Process.GetProcessesByName("steam");
        foreach (var process in steam)
            process.Dispose();
        if (steam.Length == 0)
            return "";
        using (var apps = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam\Apps"))
        {
            if (apps == null)
                return "";
            foreach (string appId in apps.GetSubKeyNames())
            {
                using (var app = apps.OpenSubKey(appId))
                {
                    if (app == null || !Equals(app.GetValue("Running"), 1))
                        continue;
                    var name = app.GetValue("Name") as string;
                    if (!String.IsNullOrWhiteSpace(name))
                        return name.Trim();
                }
            }
        }
        return "";
    }

    private static object MakeEvent(long sequence, string kind, string stamp, object data)
    {
        return new { id = Guid.NewGuid().ToString("N"), sequence = sequence,
                     type = kind, occurred_at = stamp, data = data };
    }

    private static string Send(Uri endpoint, string token, object payload)
    {
        try
        {
            byte[] bytes = Encoding.UTF8.GetBytes(Json.Serialize(payload));
            var request = (HttpWebRequest)WebRequest.Create(endpoint);
            request.Method = "POST";
            request.Proxy = null;
            request.AllowAutoRedirect = false;
            request.Timeout = request.ReadWriteTimeout = 4000;
            request.ContentType = "application/json";
            request.ContentLength = bytes.Length;
            request.Headers["Authorization"] = "Bearer " + token;
            request.Headers["X-Protocol-Version"] = "2";
            using (var stream = request.GetRequestStream())
                stream.Write(bytes, 0, bytes.Length);
            using (var response = (HttpWebResponse)request.GetResponse())
            using (var body = new StreamReader(response.GetResponseStream()))
            {
                var receipt = Json.Deserialize<Dictionary<string, object>>(body.ReadToEnd());
                var accepted = receipt["accepted"] as System.Collections.IList;
                return accepted != null && accepted.Count == 2 ? "accepted" : "incomplete";
            }
        }
        catch (WebException error)
        {
            using (var response = error.Response as HttpWebResponse)
                return response == null ? error.Status.ToString() : "HTTP " + (int)response.StatusCode;
        }
        catch (IOException) { return "unavailable"; }
    }

    private static void WriteState(string state, string detail)
    {
        WriteJson("runtime-state.json", new { state = state, detail = detail, at = DateTime.UtcNow.ToString("o") });
    }

    private static void WriteJson(string file, object value)
    {
        string path = Path.Combine(Home, file);
        string pending = path + ".tmp";
        File.WriteAllText(pending, Json.Serialize(value));
        if (File.Exists(path))
            File.Replace(pending, path, null);
        else
            File.Move(pending, path);
    }
}