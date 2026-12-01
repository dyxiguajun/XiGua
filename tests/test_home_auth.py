import base64
import json
import threading
from datetime import datetime, timedelta, timezone
from http.client import HTTPConnection

import pytest

from deploy.home_auth import COOKIE, HomeAuth, password_digest


ORIGIN = "https://home.example.test"
PASSWORD = "local test password"


@pytest.fixture()
def service(monkeypatch):
    salt = b"0123456789abcdef"
    digest = password_digest(PASSWORD, salt)
    encoded_hash = ":".join(base64.b64encode(value).decode() for value in (salt, digest))
    monkeypatch.setenv("XIGUA_HOME_AUTH_ORIGIN", ORIGIN)
    monkeypatch.setenv("XIGUA_HOME_ADMIN_USERNAME", "admin")
    monkeypatch.setenv("XIGUA_HOME_ADMIN_HASH", encoded_hash)
    with HomeAuth(("127.0.0.1", 0)) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server
        finally:
            server.shutdown()
            thread.join()


def request(service, endpoint, *, body=None, origin=ORIGIN, cookie=None, headers=None):
    headers = {"Origin": origin, **(headers or {})}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if cookie is not None:
        headers["Cookie"] = cookie
    client = HTTPConnection("127.0.0.1", service.server_port, timeout=3)
    try:
        client.request(
            "GET" if body is None else "POST",
            endpoint if endpoint.startswith("/") else f"/api/home-auth/{endpoint}",
            body=None if body is None else json.dumps(body),
            headers=headers,
        )
        response = client.getresponse()
        payload = response.read()
        return response.status, json.loads(payload) if payload else None, response.headers
    finally:
        client.close()


def test_admin_session_can_be_rotated_and_revoked(service):
    assert request(service, "session")[1] == {"enabled": True, "user": None}
    credentials = {"username": "admin", "password": PASSWORD}
    status, state, headers = request(service, "login", body=credentials)
    assert status == 200
    assert state["user"] == {"username": "admin", "role": "admin"}
    assert headers["Cache-Control"] == "no-store"
    cookie, *flags = headers["Set-Cookie"].split("; ")
    assert cookie.startswith(COOKIE + "=")
    assert {"Path=/", "Secure", "HttpOnly", "SameSite=Strict"} <= set(flags)
    assert request(service, "session", cookie=cookie)[1] == state

    _, _, refreshed = request(service, "login", body=credentials, cookie=cookie)
    new_cookie = refreshed["Set-Cookie"].split("; ", 1)[0]
    assert new_cookie != cookie
    assert request(service, "session", cookie=cookie)[1]["user"] is None
    assert request(service, "logout", body={}, cookie=new_cookie)[0] == 200
    assert request(service, "session", cookie=new_cookie)[1]["user"] is None


def test_credentials_and_origin_are_checked(service):
    credentials = {"username": "admin", "password": PASSWORD}
    assert request(service, "login", body=credentials, origin="https://other.example.test")[0] == 403
    assert request(service, "login", body={"username": "admin", "password": "incorrect"})[0] == 401
    assert request(service, "login", body={"username": "admin"})[0] == 400
    assert not service.sessions


def test_dashboard_link_and_tailnet_owner_gate(service):
    gate = "/internal/dashboard-access"
    assert request(service, gate)[0] == 403
    service.console_hosts["dashboard"] = "nas.tailnet.ts.net:9445"
    service.dashboard_owner = "owner@example.test"
    assert request(service, "session")[1]["user"] is None
    _, state, response_headers = request(service, "login", body={"username": "admin", "password": PASSWORD})
    assert state["user"]["dashboardUrl"] == "https://nas.tailnet.ts.net:9445/"
    login_cookie = response_headers["Set-Cookie"].split("; ")[0]
    assert request(service, gate, cookie=login_cookie)[0] == 403

    owner = {"Host": service.console_hosts["dashboard"], "X-Forwarded-Proto": "https", "Tailscale-User-Login": "OWNER@example.test"}
    assert request(service, gate, headers=owner)[0] == 204
    assert request(service, gate, headers={**owner, "Tailscale-User-Login": "member@example.test"})[0] == 403
    assert request(service, gate, headers={**owner, "X-Forwarded-Proto": "http"})[0] == 403
    assert request(service, gate, headers={**owner, "Host": "nas.tailnet.ts.net:9443"})[0] == 403


def test_status_projections_keep_details_behind_the_admin_session(service):
    current = datetime.now(timezone.utc)
    now = current.isoformat()
    previous = (current - timedelta(minutes=1)).isoformat()
    service.status_feed.labels = {"editor": "在写代码"}
    service.status_feed.share_battery = True
    service.status_feed.feeds = ([
        {"group": "public", "name": "home", "results": [
            {"status": 200, "success": True, "timestamp": now, "duration": 120_000_000},
            {"status": 503, "success": False, "timestamp": previous, "duration": 350_000_000, "errors": ["private probe error"]},
        ] + [{"success": True, "timestamp": (current - timedelta(minutes=minute)).isoformat()}
             for minute in range(12, 1, -1)]},
        {"group": "internal", "name": "home-origin", "results": [
            {"status": 503, "success": False, "timestamp": now, "errors": ["origin unavailable"]}]},
    ], {"success": True, "data": {
        "pc": {"access_time": now, "app": "editor", "machine": "workstation", "window_title": "private file"},
        "mobile": {"access_time": now, "battery": {"level": 68, "charging": True}},
    }})
    status, visitor, _ = request(service, "/api/status")
    assert status == 200
    assert "monitoring" not in visitor
    home = visitor["services"][0]
    assert (home["name"], home["status"]) == ("西瓜主页", "up")
    assert len(home["history"]) == 10
    assert all(set(sample) == {"at", "status"} for sample in home["history"])
    assert home["history"][-2:] == [{"at": previous, "status": "down"}, {"at": now, "status": "up"}]
    assert len(visitor["services"]) == 3
    assert visitor["devices"][0] == {"name": "电脑", "status": "recent", "activity": "在写代码", "updatedMinutes": 0}
    assert visitor["devices"][1]["battery"] == 68
    assert request(service, "/api/status/admin")[0] == 401
    _, _, headers = request(service, "login", body={"username": "admin", "password": PASSWORD})
    cookie = headers["Set-Cookie"].split("; ")[0]
    status, admin, details_headers = request(service, "/api/status/admin", cookie=cookie)
    assert status == 200
    assert details_headers["Cache-Control"] == "private, no-store"
    assert admin["devices"][0]["windowTitle"] == "private file"
    assert admin["monitoring"]["network"]["history"] == []
    assert admin["services"][0]["history"][-2:] == [
        {"at": previous, "status": "down"}, {"at": now, "status": "up", "durationMs": 120},
    ]
    assert admin["services"][3]["error"] == "origin unavailable"
    assert request(service, "logout", cookie=cookie, body={})[0] == 200
    assert request(service, "/api/status/admin", cookie=cookie)[0] == 401



def test_wallpaper_review_requires_admin_and_keeps_sensitive_entries_private(service, tmp_path):
    from deploy.home_wallpapers import WallpaperReviews

    service.wallpapers = WallpaperReviews(tmp_path / "wallpapers.sqlite3")
    public = {
        "id": "a" * 64, "audience": "public", "layout": "pc",
        "url": "https://upload.wikimedia.org/wikipedia/commons/a/ab/Fixture.jpg",
        "source": "https://commons.wikimedia.org/wiki/File:Fixture.jpg",
        "title": "Review fixture", "author": "Fixture photographer",
        "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
    }
    base = "/api/wallpapers"
    review = base + "/review"
    assert request(service, base)[1]["items"] == []
    assert request(service, review)[0] == 401
    assert request(service, review, body=public)[0] == 401

    _, _, headers = request(service, "login", body={"username": "admin", "password": PASSWORD})
    cookie = headers["Set-Cookie"].split("; ")[0]
    assert request(service, review, body=public, cookie=cookie, origin="https://other.example.test")[0] == 403
    assert request(service, review, body={**public, "url": "https://www.loliapi.com/acg/pc/"}, cookie=cookie)[0] == 400
    assert request(service, review, body=public, cookie=cookie)[0] == 200
    assert request(service, base)[1]["items"] == [public]

    sensitive = {**public, "audience": "sensitive"}
    assert request(service, review, body=sensitive, cookie=cookie)[0] == 200
    assert request(service, base, cookie=cookie)[1]["items"] == []
    assert request(service, base + "/admin")[0] == 401
    status, state, headers = request(service, base + "/admin", cookie=cookie)
    assert status == 200
    assert headers["Cache-Control"] == "private, no-store"
    assert state["items"] == [sensitive]

    assert request(service, review, body={"id": public["id"], "audience": "remove"}, cookie=cookie)[0] == 200
    assert request(service, review, cookie=cookie)[1]["items"] == []
    assert request(service, "logout", cookie=cookie, body={})[0] == 200
    assert request(service, base + "/admin", cookie=cookie)[0] == 401


def test_offline_heartbeat_diagnostics_are_admin_only(service, tmp_path):
    from deploy.home_presence import Presence

    registry = tmp_path / "devices.json"
    registry.write_text(json.dumps({"yoga": {"name": "Yoga", "keySha256": "a" * 64}}))
    state = tmp_path / "yoga.json"
    received = datetime.now(timezone.utc) - timedelta(seconds=125)
    snapshot = {"receivedAt": received.isoformat(), "paused": False}
    state.write_text(json.dumps(snapshot))
    service.presence = Presence(registry, tmp_path)
    assert request(service, "/api/status")[1]["devices"] == [
        {"id": "yoga", "name": "Yoga", "status": "stale", "updatedMinutes": 2},
    ]

    _, _, headers = request(service, "login", body={"username": "admin", "password": PASSWORD})
    cookie = headers["Set-Cookie"].split("; ")[0]
    offline, = request(service, "/api/status/admin", cookie=cookie)[1]["devices"]
    assert offline["updatedAt"] == received.isoformat()
    assert offline["heartbeat"]["ageSeconds"] >= 125
    assert offline["heartbeat"]["expiresAfterSeconds"] == 90
    assert offline["heartbeat"]["offlineSince"] == (received + timedelta(seconds=90)).isoformat()
    assert "lastPauseReason" not in offline

    state.write_text(json.dumps({**snapshot, "paused": True, "pauseReason": "memory_pressure"}))
    paused, = request(service, "/api/status/admin", cookie=cookie)[1]["devices"]
    assert paused["lastPauseReason"] == "memory_pressure"
    assert "lastPauseReason" not in request(service, "/api/status")[1]["devices"][0]
