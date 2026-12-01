#!/usr/bin/env python3
"""Connect the official ActivityWatch macOS watchers to XiGua's current status."""

import argparse
import json
import os
import platform
import plistlib
import re
import signal
import ssl
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

CONFIG_DIR = Path.home() / "Library/Application Support/XiGua Presence"
ACTIVITYWATCH = Path("/Applications/ActivityWatch.app/Contents")
LOCAL_URL = "http://127.0.0.1:5658"
LABEL = "org.xigua.home-presence"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


SYSTEM_CA = Path("/etc/ssl/cert.pem")
TLS = ssl.create_default_context(cafile=str(SYSTEM_CA) if SYSTEM_CA.is_file() else None)
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect,
                                   urllib.request.HTTPSHandler(context=TLS))


def url_json(url, *, body=None, headers=None):
    request = urllib.request.Request(url, data=body, headers=headers or {})
    with HTTP.open(request, timeout=4) as response:
        return json.load(response)


def now():
    return datetime.now(timezone.utc)


def output(command):
    return subprocess.check_output(command, timeout=4, stderr=subprocess.DEVNULL, text=True)


def battery():
    result = output(("/usr/bin/pmset", "-g", "batt"))
    match = re.search(r"(\d+)%;\s*([^;]+);", result)
    if match:
        return {"level": int(match[1]), "charging": match[2].strip() == "charging"}
    return None


def media(executable, allowed):
    if not allowed:
        return {"status": "closed"}
    track = json.loads(output((executable, "get", "--micros", "--no-artwork"))) or {}
    source = track.get("bundleIdentifier")
    if source not in allowed or not track.get("title"):
        return {"status": "closed"}
    result = {key: str(track.get(key) or "") for key in ("title", "artist", "album")}
    result.update(source=source, status="playing" if track.get("playing") else "paused")
    for original, target in (("durationMicros", "duration_ms"), ("elapsedTimeMicros", "position_ms")):
        value = track.get(original)
        if type(value) is int and value >= 0:
            result[target] = value // 1000
    stamp = track.get("timestampEpochMicros")
    if type(stamp) is int and stamp > 0:
        result["position_age_ms"] = min(90_000, max(0, time.time_ns() // 1_000_000 - stamp // 1000))
    return result


class Bridge:
    def __init__(self, directory):
        self.directory = directory
        self.config = json.loads((directory / "client.json").read_text())
        self.target = self.config["endpoint"]
        url = urllib.parse.urlsplit(self.target)
        if (url.path != "/api/v2/ingest" or url.username or url.password or url.query or url.fragment
                or (url.scheme != "https" and not (url.scheme == "http" and url.hostname == "127.0.0.1"))):
            raise ValueError("Use a private HTTPS ingestion URL or an IPv4 loopback test URL.")
        self.token = (directory / "upload.key").read_text().strip()
        self.session = uuid.uuid4().hex
        self.started = now()
        self.resumed = now()
        self.sequence = 0
        self.last_sync = -60.0
        self.children = {}
        self.paused = None
        self.last_error = ""
        self.running = True

    def child(self, name, command):
        process = self.children.get(name)
        if process is None or process.poll() is not None:
            self.children[name] = subprocess.Popen(command, start_new_session=True)

    def sync_history(self):
        folder = self.config.get("syncDirectory")
        if folder and time.monotonic() - self.last_sync >= 60:
            self.child("sync", [ACTIVITYWATCH / "Frameworks/aw-sync", "--profile", "xigua-home",
                                "--port", "5658", "--sync-dir", folder, "sync"])
            self.last_sync = time.monotonic()

    def stop_child(self, name):
        process = self.children.pop(name, None)
        if process is None or process.poll() is not None:
            return
        os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()

    def latest(self, kind, stamp):
        buckets = url_json(f"{LOCAL_URL}/api/0/buckets")
        key = next((name for name in buckets if name.startswith(f"aw-watcher-{kind}_") and "-synced-from-" not in name), "")
        if not key:
            return {}
        events = url_json(f"{LOCAL_URL}/api/0/buckets/{urllib.parse.quote(key, safe='')}/events?limit=1")
        if not events:
            return {}
        event = events[0]
        start = datetime.fromisoformat(event["timestamp"])
        end = start + timedelta(seconds=float(event.get("duration", 0)))
        if end < self.resumed or stamp - end > timedelta(seconds=25):
            return {}
        return event["data"]

    def events(self, stamp):
        window = self.latest("window", stamp)
        idle = self.latest("afk", stamp).get("status") == "afk"
        device = {"idle": idle}
        if level := battery():
            device["battery"] = level
        playing = {"status": "closed"}
        try:
            playing = media(self.config.get("mediaControl", "/opt/homebrew/bin/media-control"),
                            self.config.get("musicPlayers", []))
        except (OSError, ValueError, subprocess.SubprocessError):
            pass
        return [
            ("window.activity", {"app": window.get("app", ""), "title": window.get("title", "")
                                 if self.config.get("windowTitles") is True else ""}),
            ("device.status", device),
            ("media.playback", playing),
        ]

    def post(self, values, stamp):
        events = []
        for kind, data in values:
            self.sequence += 1
            events.append({"id": uuid.uuid4().hex, "sequence": self.sequence, "type": kind,
                           "occurred_at": stamp.isoformat(), "trigger": "heartbeat", "data": data})
        envelope = {
            "protocol_version": 2,
            "client": {"name": "xigua-activitywatch-bridge", "version": "1", "platform": "macos",
                       "os_version": platform.mac_ver()[0], "capabilities": [kind for kind, _ in values]},
            "device": {"id": self.config["deviceId"]},
            "session": {"id": self.session, "started_at": self.started.isoformat()},
            "sent_at": stamp.isoformat(),
            "policy": {"privacy_mode": self.paused, "sample_interval_ms": 8000, "heartbeat_ms": 8000,
                       "media_idle_timeout_ms": 0, "title_max_chars": 240, "title_truncate_chars": 240},
            "events": events,
        }
        response = url_json(self.target, body=json.dumps(envelope).encode(), headers={
            "Content-Type": "application/json", "X-Protocol-Version": "2",
            "X-App-Version": "1", "Authorization": f"Bearer {self.token}",
        })
        if len(response.get("accepted", [])) != len(events):
            raise ValueError("The server rejected a presence event")

    def step(self):
        paused = (self.directory / "paused").exists()
        args = ["--host", "127.0.0.1", "--port", "5658"]
        if paused:
            self.stop_child("window")
            self.stop_child("afk")
        else:
            if self.paused is not False:
                self.resumed = now()
            binary = ACTIVITYWATCH / "MacOS"
            titles = [] if self.config.get("windowTitles") is True else ["--exclude-title"]
            excluded = self.config.get("excludeApps", [])
            self.child("window", [binary / "aw-watcher-window", *args, *titles,
                                  *(["--exclude-apps", *excluded] if excluded else [])])
            self.child("afk", [binary / "aw-watcher-afk", *args])
        self.paused = paused
        stamp = now()
        self.sync_history()
        self.post([] if paused else self.events(stamp), stamp)

    def run(self):
        for sig in (signal.SIGINT, signal.SIGTERM):
            signal.signal(sig, lambda *_: setattr(self, "running", False))
        self.child("server", [
            ACTIVITYWATCH / "Frameworks/aw-server-rust", "--profile", "xigua-home", "--host", "127.0.0.1",
            "--port", "5658", "--dbpath", self.directory / "activity.sqlite", "--no-legacy-import",
            "--webpath", ACTIVITYWATCH / "Resources/aw_server/static",
        ])
        if folder := self.config.get("syncthingHome"):
            self.sync_command = [self.config.get("syncthing", "/opt/homebrew/bin/syncthing"), "serve",
                                 "--home", folder, "--no-browser", "--no-upgrade",
                                 "--log-file", "-", "--log-level", "WARN"]
        else:
            self.sync_command = []
        try:
            while self.running:
                try:
                    if self.children["server"].poll() is not None:
                        raise SystemExit("The private ActivityWatch server exited")
                    if self.sync_command:
                        self.child("syncthing", self.sync_command)
                    self.step()
                    self.last_error = ""
                except (OSError, KeyError, ValueError, subprocess.SubprocessError) as error:
                    status = getattr(error, "code", type(error).__name__)
                    if status != self.last_error:
                        print(f"Presence update failed ({status}); will retry", file=sys.stderr, flush=True)
                        self.last_error = status
                for _ in range(8):
                    if not self.running or (self.directory / "paused").exists() != self.paused:
                        break
                    time.sleep(1)
        finally:
            for child in ("window", "afk", "sync", "syncthing", "server"):
                self.stop_child(child)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", type=Path, default=CONFIG_DIR)
    parser.add_argument("command", choices=("run", "pause", "resume", "launch-agent"))
    options = parser.parse_args()
    folder = options.config.expanduser().resolve()
    if options.command == "run":
        Bridge(folder).run()
    elif options.command == "pause":
        (folder / "paused").touch()
    elif options.command == "resume":
        (folder / "paused").unlink(missing_ok=True)
    else:
        plistlib.dump({
            "Label": LABEL,
            "ProgramArguments": [sys.executable, str(Path(__file__).resolve()), "--config", str(folder), "run"],
            "RunAtLoad": True, "KeepAlive": {"SuccessfulExit": False},
            "StandardOutPath": str(folder / "launch.log"), "StandardErrorPath": str(folder / "launch.log"),
        }, sys.stdout.buffer)


if __name__ == "__main__":
    main()
