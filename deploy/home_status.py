"""Read Gatus and optional owner-operated presence feeds for the homepage."""

import json
import os
import threading
import time
import urllib.request
from datetime import datetime, timezone

if __package__:
    from .home_network import NetworkTimeline
else:
    from home_network import NetworkTimeline


PUBLIC_SERVICES = {"home": "西瓜主页", "progress": "Progress", "bili-cc": "字幕提取器"}
HISTORY_LIMIT = 10


def as_time(value):
    try:
        stamp = datetime.fromisoformat(value)
        return stamp.astimezone(timezone.utc) if stamp.tzinfo else None
    except (TypeError, ValueError):
        return None


def fresh(stamp, seconds):
    return stamp is not None and -30 <= (datetime.now(timezone.utc) - stamp).total_seconds() < seconds


def read_json(url):
    if not url:
        return None
    try:
        with urllib.request.urlopen(url, timeout=2) as response:
            return json.loads(response.read(256 * 1024))
    except (OSError, ValueError):
        return None


def service_rows(value, admin):
    rows = {}
    for row in value if isinstance(value, list) else []:
        if isinstance(row, dict) and isinstance(row.get("group"), str) and isinstance(row.get("name"), str):
            rows[(row["group"], row["name"])] = row
    targets = [("public", key, name) for key, name in PUBLIC_SERVICES.items()]
    if admin:
        targets.append(("internal", "home-origin", "主页内网源站"))
    services = []
    for group, key, name in targets:
        item = {"name": name, "status": "unknown"}
        if admin:
            item["id"] = key
        results = rows.get((group, key), {}).get("results")
        checks = {stamp: result for result in (results if isinstance(results, list) else []) if isinstance(result, dict)
                  if (stamp := as_time(result.get("timestamp"))) is not None}
        if checks:
            stamp = max(checks)
            result = checks[stamp]
            if fresh(stamp, 180) and isinstance(result.get("success"), bool):
                item["status"] = "up" if result["success"] else "down"
            if admin:
                item["checkedAt"] = stamp.isoformat()
                if type(result.get("duration")) is int:
                    item["durationMs"] = round(result["duration"] / 1_000_000)
                if type(result.get("status")) is int and result["status"] > 0:
                    item["httpStatus"] = result["status"]
                errors = result.get("errors") or []
                if isinstance(errors, list) and errors and isinstance(errors[0], str):
                    item["error"] = errors[0][:240]
        history = []
        for stamp in sorted(checks)[-HISTORY_LIMIT:]:
            result = checks[stamp]
            success = result.get("success")
            if not isinstance(success, bool):
                continue
            check = {"at": stamp.isoformat(), "status": "up" if success else "down"}
            duration = result.get("duration")
            if admin and success and type(duration) is int and duration >= 0:
                check["durationMs"] = round(duration / 1_000_000)
            history.append(check)
        if history:
            item["history"] = history
        services.append(item)
    return services


def device_rows(value, admin, labels, share_battery):
    data = value.get("data") if isinstance(value, dict) and value.get("success") is True else None
    if not isinstance(data, dict):
        return []
    devices = []
    for key, name in (("pc", "电脑"), ("mobile", "手机")):
        row = data.get(key)
        if not isinstance(row, dict):
            continue
        stamp = as_time(row.get("access_time"))
        paused = row.get("state") == "paused" or row.get("privacy_mode") is True or row.get("app") == "private mode"
        status = "paused" if paused else "recent" if fresh(stamp, 300) else "stale" if stamp else "unknown"
        item = {"name": name, "status": status}
        if (app := row.get("app")) and isinstance(app, str) and status == "recent" and app in labels:
            item["activity"] = labels[app]
        battery = row.get("battery")
        if status == "recent" and (admin or share_battery) and isinstance(battery, dict):
            level = battery.get("level")
            if type(level) is int and 0 <= level <= 100:
                item["battery"] = level
                if type(battery.get("charging")) is bool:
                    item["charging"] = battery["charging"]
        if stamp and not paused:
            item["updatedMinutes"] = max(0, int((datetime.now(timezone.utc) - stamp).total_seconds() // 60))
        if admin:
            if stamp:
                item["updatedAt"] = stamp.isoformat()
            for source, target in (("machine", "device"), ("app", "application"), ("window_title", "windowTitle")):
                if isinstance(row.get(source), str) and (source == "machine" or status == "recent"):
                    item[target] = row[source][:240]
        devices.append(item)
    return devices


class HomeStatus:
    def __init__(self):
        self.monitor = os.environ.get("XIGUA_HOME_MONITOR_API")
        self.presence = os.environ.get("XIGUA_HOME_PRESENCE_API")
        labels = json.loads(os.environ.get("XIGUA_HOME_PUBLIC_APPS", "{}"))
        if not isinstance(labels, dict) or any(not isinstance(label, str) or len(label) > 80 for label in labels.values()):
            raise ValueError("Configure XIGUA_HOME_PUBLIC_APPS as a JSON object of app names and labels.")
        self.labels = labels
        self.share_battery = os.environ.get("XIGUA_HOME_SHARE_BATTERY") == "1"
        self.feeds = (None, None)
        self.network = NetworkTimeline(
            os.environ.get("XIGUA_HOME_NET_DEV"),
            os.environ.get("XIGUA_HOME_NET_ROUTE"),
            os.environ.get("XIGUA_HOME_NET_INTERFACE"),
        )

    def start(self):
        if self.monitor or self.presence or self.network.device_table:
            threading.Thread(target=self.refresh, name="home-status", daemon=True).start()

    def refresh(self):
        while True:
            self.feeds = (read_json(self.monitor), read_json(self.presence))
            self.network.sample()
            time.sleep(20)

    def read(self, admin):
        monitor, presence = self.feeds
        result = {"services": service_rows(monitor, admin), "devices": device_rows(presence, admin, self.labels, self.share_battery)}
        if admin:
            result["monitoring"] = {"network": self.network.snapshot}
        return result
