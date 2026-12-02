using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

internal static class QuietCollector
{
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, IntPtr value, uint length);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [StructLayout(LayoutKind.Sequential)] struct BasicLimits
    {
        public long ProcessTime, JobTime;
        public uint Flags;
        public UIntPtr MinWorkingSet, MaxWorkingSet;
        public uint Processes;
        public UIntPtr Affinity;
        public uint Priority, Scheduling;
    }
    [StructLayout(LayoutKind.Sequential)] struct ExtendedLimits
    {
        public BasicLimits Basic;
        public ulong ReadOps, WriteOps, OtherOps, ReadBytes, WriteBytes, OtherBytes;
        public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }

    private static readonly object LogLock = new object();

    private static void Log(string path, string message)
    {
        lock (LogLock)
        {
            try
            {
                if (File.Exists(path) && new FileInfo(path).Length >= 65536)
                {
                    if (File.Exists(path + ".old")) File.Delete(path + ".old");
                    File.Move(path, path + ".old");
                }
                File.AppendAllText(path, DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture) + " " + message + Environment.NewLine);
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    private static int Main(string[] args)
    {
        if (args.Length != 1) return 64;
        string log = Path.Combine(Path.GetDirectoryName(args[0]), "launcher.log");
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) { Log(log, "job creation failed"); return 70; }
        try
        {
            var limits = new ExtendedLimits();
            limits.Basic.Flags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            int bytes = Marshal.SizeOf(limits);
            IntPtr pointer = Marshal.AllocHGlobal(bytes);
            try
            {
                Marshal.StructureToPtr(limits, pointer, false);
                if (!SetInformationJobObject(job, 9, pointer, (uint)bytes))
                {
                    Log(log, "job configuration failed");
                    return 70;
                }
            }
            finally { Marshal.FreeHGlobal(pointer); }

            string[] config = File.ReadAllLines(args[0]);
            if (config.Length != 3 || !Path.IsPathRooted(config[0]) ||
                !String.Equals(Path.GetFileName(config[0]), "node.exe", StringComparison.OrdinalIgnoreCase)) return 64;
            using (var child = new Process())
            {
                child.StartInfo = new ProcessStartInfo(config[0], config[1]) {
                    WorkingDirectory = config[2], UseShellExecute = false, CreateNoWindow = true,
                    RedirectStandardOutput = true, RedirectStandardError = true
                };
                child.OutputDataReceived += (sender, e) => {
                    if (e.Data == "Private NAS collector connected" || e.Data == "Private NAS collector unavailable")
                        Log(log, e.Data);
                };
                child.ErrorDataReceived += (sender, e) => {
                    if (e.Data == "Private NAS collector unavailable") Log(log, e.Data);
                };
                if (!child.Start()) return 70;
                if (!AssignProcessToJobObject(job, child.Handle))
                {
                    int code = Marshal.GetLastWin32Error();
                    try { child.Kill(); } catch (InvalidOperationException) { }
                    Log(log, "job assignment failed (" + code + ")");
                    return 70;
                }
                Log(log, "collector started pid=" + child.Id);
                child.BeginOutputReadLine();
                child.BeginErrorReadLine();
                child.WaitForExit();
                Log(log, "collector exited code=" + child.ExitCode);
                // The scheduled publisher should always remain resident.
                return child.ExitCode == 0 ? 75 : child.ExitCode;
            }
        }
        catch (Exception error)
        {
            Log(log, "launcher failure: " + error.GetType().Name);
            return 70;
        }
        finally { CloseHandle(job); }
    }
}
