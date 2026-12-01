import gzip
import hashlib
import json
import secrets
from datetime import datetime, timedelta, timezone

from deploy.home_presence import MAX_BODY, Presence


TOKEN = secrets.token_urlsafe(24)


def make_presence(tmp_path):
    registry = tmp_path / "devices.json"
    registry.write_text(json.dumps({
        "mac": {"keySha256": hashlib.sha256(TOKEN.encode()).hexdigest(),
                "name": "Mac", "shareApp": True, "shareBattery": True, "shareMusic": True},
        "pc": {"keySha256": hashlib.sha256(b"other secret").hexdigest(), "name": "PC"},
    }))
    return Presence(registry, tmp_path)


def ingest(presence, stamp, events=(), *, paused=False, key="mac", token=TOKEN, zipped=False):
    headers = {"Authorization": f"Bearer {token}", "X-Protocol-Version": "2"}
    payload = {
        "protocol_version": 2, "device": {"id": key}, "session": {"id": "fixture"},
        "sent_at": stamp.isoformat(), "policy": {"privacy_mode": paused},
        "events": [{"type": kind, "data": data, "id": str(index), "sequence": index,
                    "occurred_at": stamp.isoformat()} for index, (kind, data) in enumerate(events, 1)],
    }
    body = json.dumps(payload).encode()
    if zipped:
        headers["Content-Encoding"] = "gzip"
        body = gzip.compress(body)
    return presence.ingest(headers, body)


def test_windows_v2_gzip_privacy_reset_and_replay(tmp_path):
    presence = make_presence(tmp_path)
    stamp = datetime.now(timezone.utc) - timedelta(seconds=10)
    events = [
        ("window.activity", {"app": "devenv", "title": "Private.cs", "process_id": 15}),
        ("media.playback", {"title": "Track", "status": "playing", "duration_ms": 180000,
                            "position_ms": 10000, "source": "Spotify", "playback_speed": 1.5}),
        ("device.status", {"battery": {"level": 60, "charging": True}, "network": {"type": "private"}}),
        ("unknown.type", {}),
    ]
    assert ingest(presence, stamp, events, key="pc")[0] == 401
    code, payload = ingest(presence, stamp, events, zipped=True)
    assert code == 200
    assert payload["accepted"] == ["1", "2", "3"]
    assert payload["ignored"][0]["code"] == "UNSUPPORTED_TYPE"
    public, = presence.rows(False, {"devenv": "Visual Studio"})
    admin, = presence.rows(True, {})
    assert public["activity"] == "Visual Studio" and public["battery"] == 60
    assert public["media"]["positionMs"] > 10000
    assert "Private.cs" not in json.dumps(public) and "network" not in json.dumps(public)
    assert admin["windowTitle"] == "Private.cs"

    pause = stamp + timedelta(seconds=1)
    assert ingest(presence, pause, events, paused=True)[0] == 200
    assert ingest(presence, stamp, events)[0] == 200
    public, = presence.rows(False, {})
    assert public == {"id": "mac", "name": "Mac", "status": "paused"}
    assert "Private.cs" not in (tmp_path / "mac.json").read_text()
    assert ingest(presence, pause + timedelta(seconds=1))[0] == 200
    current, = presence.rows(True, {})
    assert "media" not in current and "application" not in current


def test_registry_revocation_stale_and_body_limits(tmp_path):
    presence = make_presence(tmp_path)
    stamp = datetime.now(timezone.utc) - timedelta(minutes=2)
    assert ingest(presence, stamp)[0] == 200
    row = presence.read("mac")
    row["receivedAt"] = stamp.isoformat()
    presence.write("mac", row)
    public, = presence.rows(False, {})
    assert public["status"] == "stale"
    assert Presence(presence.config, tmp_path).rows(False, {}) == [public]
    presence.config.write_text("{}")
    assert ingest(presence, stamp + timedelta(seconds=1))[0] == 401
    assert not presence.rows(False, {})
    assert presence.ingest({"Authorization": f"Bearer {TOKEN}", "Content-Encoding": "gzip"},
                           gzip.compress(b"x" * (MAX_BODY + 1)))[0] == 400



def test_windows_program_and_usage_history_are_admin_only(tmp_path):
    presence = make_presence(tmp_path)
    stamp = datetime.now(timezone.utc) - timedelta(seconds=15)
    events = [
        ("window.activity", {"app": "A Game", "program": "browser", "title": "Private tab title", "tabs": ["Private"], "url": "https://example.test"}),
        ("device.status", {"usage": {"memoryPct": 41, "cpuPct": 12, "secret": 40}}),
    ]
    assert ingest(presence, stamp, events)[0] == 200
    assert ingest(presence, stamp, events)[0] == 200
    assert ingest(presence, stamp + timedelta(seconds=2), [
        ("device.status", {"usage": {"memoryPct": 43, "cpuPct": 110}}),
    ])[0] == 200

    visitor, = presence.rows(False, {})
    admin, = presence.rows(True, {})
    assert visitor["activity"] == "A Game"
    assert "application" not in visitor and "usageHistory" not in visitor
    assert admin["application"] == "browser"
    assert "windowTitle" not in admin
    assert admin["usageHistory"] == [
        {"at": stamp.isoformat(), "memoryPct": 41, "cpuPct": 12},
        {"at": (stamp + timedelta(seconds=2)).isoformat(), "memoryPct": 43},
    ]
    stored = (tmp_path / "mac.json").read_text()
    assert "Private" not in stored and "https://" not in stored and "secret" not in stored
