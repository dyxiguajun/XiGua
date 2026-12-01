"""Retain one current presence snapshot per authorized SpyYourDesktop v2 device."""

import gzip
import hashlib
import hmac
import io
import json
import re
import tempfile
import zlib
from datetime import datetime, timedelta, timezone
from pathlib import Path

if __package__:
    from .home_status import as_time
else:
    from home_status import as_time


INGEST = "/api/v2/ingest"
MAX_BODY = 64 * 1024
ONLINE_SECONDS = 90
USAGE_SAMPLES = 90
USAGE_WINDOW = timedelta(minutes=30)
PAUSE_REASONS = ("memory_pressure", "manual")
TYPES = {"window.activity", "media.playback", "device.status"}
DEVICE_ID = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}")


def bounded_text(value, limit=240):
    return " ".join(value.split())[:limit] if isinstance(value, str) else ""


def bounded_int(value, maximum):
    return value if type(value) is int and 0 <= value <= maximum else None


def decode_body(body, encoding):
    if encoding == "gzip":
        with gzip.GzipFile(fileobj=io.BytesIO(body)) as source:
            body = source.read(MAX_BODY + 1)
    elif encoding not in ("", "identity"):
        raise ValueError
    if len(body) > MAX_BODY:
        raise ValueError
    return json.loads(body)


def clean_event(kind, data):
    if kind == "window.activity":
        program = bounded_text(data.get("program"), 120)
        return {
            "app": bounded_text(data.get("app"), 120),
            "title": "" if "program" in data else bounded_text(data.get("title")),
            "program": program,
        }
    if kind == "device.status":
        battery = data.get("battery")
        clean = {}
        if isinstance(battery, dict) and (level := bounded_int(battery.get("level"), 100)) is not None:
            clean["battery"] = level
            if type(battery.get("charging")) is bool:
                clean["charging"] = battery["charging"]
        if type(data.get("idle")) is bool:
            clean["idle"] = data["idle"]
        usage = data.get("usage")
        if isinstance(usage, dict):
            percent = {
                key: usage[key] for key in ("cpuPct", "memoryPct")
                if bounded_int(usage.get(key), 100) is not None
            }
            if percent:
                clean["usage"] = percent
        return clean
    status = bounded_text(data.get("status"), 24)
    if status == "closed":
        return {"status": "closed"}
    clean = {field: bounded_text(data.get(field), 160) for field in ("title", "artist", "album", "source")}
    clean["status"] = status if status in {"playing", "paused", "stopped", "changing"} else "unknown"
    for source, target in (("duration_ms", "durationMs"), ("position_ms", "positionMs"), ("position_age_ms", "positionAgeMs")):
        if (value := bounded_int(data.get(source), 7 * 86400 * 1000)) is not None:
            clean[target] = value
    speed = data.get("playback_speed")
    if type(speed) in (int, float) and 0 <= speed <= 16:
        clean["speed"] = speed
    return clean


class Presence:
    def __init__(self, config, directory):
        self.config = Path(config) if config else None
        self.directory = Path(directory) if directory else None

    def devices(self):
        if not self.config or not self.directory:
            return {}
        try:
            registry = json.loads(self.config.read_bytes())
        except (OSError, ValueError):
            return {}
        if not isinstance(registry, dict):
            return {}
        return {
            key: cfg for key, cfg in registry.items()
            if DEVICE_ID.fullmatch(key) and isinstance(cfg, dict)
            and isinstance(cfg.get("keySha256"), str) and re.fullmatch(r"[a-f0-9]{64}", cfg["keySha256"])
        }

    def read(self, key):
        try:
            row = json.loads((self.directory / f"{key}.json").read_bytes())
        except (OSError, ValueError):
            return {}
        return row if isinstance(row, dict) else {}

    def write(self, key, row):
        target_path = None
        try:
            with tempfile.NamedTemporaryFile(mode="w", dir=self.directory, delete=False) as target:
                target_path = Path(target.name)
                json.dump(row, target, separators=(",", ":"), ensure_ascii=True)
            target_path.replace(self.directory / f"{key}.json")
        finally:
            if target_path is not None:
                target_path.unlink(missing_ok=True)

    def ingest(self, headers, body):
        auth = headers.get("Authorization", "").split()
        if len(auth) != 2 or auth[0].casefold() != "bearer" or not 16 <= len(auth[1]) <= 256:
            return 401, {"error": "UNAUTHORIZED"}
        try:
            token = hashlib.sha256(auth[1].encode("ascii")).hexdigest()
        except UnicodeError:
            return 401, {"error": "UNAUTHORIZED"}

        try:
            envelope = decode_body(body, headers.get("Content-Encoding", "").casefold())
            if headers.get("X-Protocol-Version") != "2" or envelope["protocol_version"] != 2:
                return 400, {"error": "VERSION_UNSUPPORTED"}
            key = envelope["device"]["id"]
            if not isinstance(key, str) or not DEVICE_ID.fullmatch(key):
                raise ValueError
            settings = self.devices().get(key, {})
            expected = settings.get("keySha256")
            if not expected or not hmac.compare_digest(token, expected):
                return 401, {"error": "UNAUTHORIZED"}
            sent = as_time(envelope["sent_at"])
            policy = envelope["policy"]
            paused = policy["privacy_mode"]
            pause_reason = policy.get("pause_reason")
            events = envelope["events"]
            session = envelope["session"]["id"]
            if (sent is None or type(paused) is not bool or not isinstance(events, list) or len(events) > 64
                    or not isinstance(session, str) or not 0 < len(session) <= 100):
                raise ValueError
            now = datetime.now(timezone.utc)
            if not now - timedelta(minutes=5) <= sent <= now + timedelta(seconds=30):
                raise ValueError
        except (EOFError, KeyError, OSError, OverflowError, TypeError, ValueError, zlib.error):
            return 400, {"error": "INVALID_REQUEST"}

        previous = self.read(key)
        last = as_time(previous.get("sentAt"))
        current = last is None or sent > last
        row = previous.copy()
        if current:
            if paused or row.get("paused") or row.get("session") != session:
                row["events"] = {}
            row.update(sentAt=sent.isoformat(), receivedAt=now.isoformat(), paused=paused, session=session)
            if paused and pause_reason in PAUSE_REASONS:
                row["pauseReason"] = pause_reason
            else:
                row.pop("pauseReason", None)
        accepted, ignored, rejected = [], [], []
        for event in events:
            ref = bounded_text(event.get("id"), 120) if isinstance(event, dict) else ""
            try:
                kind = event["type"]
                if not isinstance(kind, str):
                    raise ValueError
                if kind not in TYPES:
                    ignored.append({"id": ref, "type": bounded_text(kind, 120), "code": "UNSUPPORTED_TYPE"})
                    continue
                occurred = as_time(event["occurred_at"])
                seq = event["sequence"]
                if (not ref or occurred is None or occurred > sent + timedelta(seconds=30)
                        or type(seq) is not int or not 0 < seq < 2**63 or not isinstance(event["data"], dict)):
                    raise ValueError
                if current and not paused and now - timedelta(seconds=ONLINE_SECONDS) <= occurred:
                    self.update_event(row, kind, event["data"], occurred, seq)
                accepted.append(ref)
            except (KeyError, OverflowError, TypeError, ValueError):
                rejected.append({"id": ref, "code": "INVALID_FIELD", "retryable": False})
        if current:
            if not paused:
                self.record_usage(row, now)
            try:
                self.write(key, row)
            except OSError:
                return 503, {"error": "TEMPORARY_UNAVAILABLE"}
        return 200, {"protocol_version": 2, "server_time": now.isoformat(), "accepted": accepted,
                     "ignored": ignored, "rejected": rejected, "pacing": {"min_interval_ms": 5000}}

    @staticmethod
    def update_event(row, kind, data, occurred, sequence):
        old = row["events"].get(kind, {})
        stamp = occurred.isoformat()
        if (stamp, sequence) > (old.get("occurredAt", ""), old.get("sequence", 0)):
            row["events"][kind] = {"occurredAt": stamp, "sequence": sequence, "data": clean_event(kind, data)}

    @staticmethod
    def record_usage(row, now):
        event = row.get("events", {}).get("device.status", {})
        stamp = as_time(event.get("occurredAt"))
        usage = event.get("data", {}).get("usage")
        if not stamp or not usage:
            return
        samples = [
            sample for sample in row.get("usage", [])
            if (when := as_time(sample.get("at"))) and now - when <= USAGE_WINDOW
        ]
        if not samples or stamp > as_time(samples[-1]["at"]):
            samples.append({"at": stamp.isoformat(), **usage})
        row["usage"] = samples[-USAGE_SAMPLES:]

    def rows(self, admin, labels):
        now = datetime.now(timezone.utc)
        results = []
        for key, settings in self.devices().items():
            row = self.read(key)
            updated = as_time(row.get("receivedAt"))
            if not updated:
                continue
            age = max(0, (now - updated).total_seconds())
            online = age < ONLINE_SECONDS
            paused = row.get("paused") is True
            item = {"id": key, "name": bounded_text(settings.get("name"), 60) or key,
                    "status": ("paused" if paused else "recent") if online else "stale"}
            if not paused or admin:
                item["updatedMinutes"] = int(age // 60)
            if admin:
                item["updatedAt"] = updated.isoformat()
                if samples := [
                    point for point in row.get("usage", [])
                    if (stamp := as_time(point.get("at"))) and now - stamp <= USAGE_WINDOW
                ]:
                    item["usageHistory"] = samples
                if not online:
                    item["heartbeat"] = {
                        "ageSeconds": int(age),
                        "expiresAfterSeconds": ONLINE_SECONDS,
                        "offlineSince": (updated + timedelta(seconds=ONLINE_SECONDS)).isoformat(),
                    }
                if paused and row.get("pauseReason") in PAUSE_REASONS:
                    item["lastPauseReason"] = row["pauseReason"]
            if online and not paused:
                events = {
                    kind: event for kind, event in row.get("events", {}).items()
                    if (stamp := as_time(event["occurredAt"])) and (now - stamp).total_seconds() < ONLINE_SECONDS
                }
                device = events.get("device.status", {}).get("data", {})
                window = events.get("window.activity", {}).get("data", {})
                app = window.get("app")
                if device.get("idle") is True:
                    item["idle"] = True
                elif app and settings.get("shareApp") is True:
                    item["activity"] = labels.get(app, app)
                if admin:
                    if program := window.get("program") or app:
                        item["application"] = program
                    if window.get("title"):
                        item["windowTitle"] = window["title"]
                if admin or settings.get("shareBattery") is True:
                    item.update({name: device[name] for name in ("battery", "charging") if name in device})
                if (media := events.get("media.playback")) and (admin or settings.get("shareMusic") is True):
                    data = media["data"]
                    if data["status"] != "closed" and data["title"]:
                        self.add_media(item, data, media["occurredAt"], now)
            results.append(item)
        return results

    @staticmethod
    def add_media(item, data, occurred_at, now):
        media = {key: value for key, value in data.items() if key != "positionAgeMs"}
        if data["status"] == "playing" and "positionMs" in data:
            samples = (now - as_time(occurred_at)).total_seconds() * 1000 + data.get("positionAgeMs", 0)
            position = round(data["positionMs"] + max(0, samples) * data.get("speed", 1))
            media["positionMs"] = min(position, media.get("durationMs") or position)
        item["media"] = media
