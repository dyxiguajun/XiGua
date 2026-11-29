"""Same-origin administrator sessions for the NAS homepage."""

import base64
import binascii
import getpass
import hashlib
import hmac
import json
import os
import re
import secrets
import sys
import time
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, HTTPServer

if __package__:
    from .home_status import HomeStatus
else:
    from home_status import HomeStatus


API = "/api/home-auth/"
COOKIE = "__Host-xigua-home-session"
SESSION_SECONDS = 8 * 60 * 60
MAX_SESSIONS = 128
MAX_BODY = 2048
HASH_ROUNDS = 600_000
DASHBOARD_PORT = 9445
TAILNET_HOST = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+ts\.net")


def password_digest(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, HASH_ROUNDS)


class HomeAuth(HTTPServer):
    def __init__(self, address=("0.0.0.0", 8080)):
        self.origin = os.environ.get("XIGUA_HOME_AUTH_ORIGIN", "https://home.dyxiguajun.dpdns.org")
        self.username = os.environ.get("XIGUA_HOME_ADMIN_USERNAME", "")
        encoded_hash = os.environ.get("XIGUA_HOME_ADMIN_HASH", "")
        if bool(self.username) != bool(encoded_hash):
            raise ValueError("Set both the administrator username and password hash.")
        if encoded_hash:
            try:
                self.salt, self.digest = (
                    base64.b64decode(value, validate=True) for value in encoded_hash.split(":")
                )
            except (ValueError, binascii.Error):
                raise ValueError("Invalid administrator password hash.") from None
            if len(self.salt) != 16 or len(self.digest) != 32:
                raise ValueError("Invalid administrator password hash.")
        self.sessions = {}
        host = os.environ.get("XIGUA_DASHBOARD_TAILNET_HOST", "").strip().lower()
        self.dashboard_owner = os.environ.get("XIGUA_DASHBOARD_OWNER", "").strip().casefold()
        if bool(host) != bool(self.dashboard_owner) or (host and not TAILNET_HOST.fullmatch(host)):
            raise ValueError("Configure the dashboard MagicDNS hostname and Tailscale login together.")
        self.dashboard_host = f"{host}:{DASHBOARD_PORT}" if host else ""
        self.status_feed = HomeStatus()
        super().__init__(address, AuthHandler)

    def get_request(self):
        connection, address = super().get_request()
        connection.settimeout(5)
        return connection, address

    def issue_session(self):
        now = time.monotonic()
        self.sessions = {token: expiry for token, expiry in self.sessions.items() if expiry > now}
        if len(self.sessions) == MAX_SESSIONS:
            del self.sessions[next(iter(self.sessions))]
        token = secrets.token_urlsafe(32)
        self.sessions[token] = now + SESSION_SECONDS
        return token


class AuthHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        # The public proxy already logs requests.
        return

    def respond(self, status, *, signed_in=False, cookie=None):
        user = {"username": self.server.username, "role": "admin"} if signed_in else None
        if user and self.server.dashboard_host:
            user["dashboardUrl"] = f"https://{self.server.dashboard_host}/"
        self.send_json(status, {"enabled": bool(self.server.username), "user": user}, cookie=cookie)

    def send_json(self, status, payload, *, cookie=None, private=False):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "private, no-store" if private else "no-store")
        if cookie is not None:
            value, max_age = cookie
            self.send_header(
                "Set-Cookie",
                f"{COOKIE}={value}; Max-Age={max_age}; Path=/; Secure; HttpOnly; SameSite=Strict",
            )
        self.end_headers()
        self.wfile.write(body)

    def session_cookie(self):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", ""))
        except CookieError:
            return ""
        return cookie[COOKIE].value if COOKIE in cookie else ""

    def do_GET(self):
        if self.path == "/healthz":
            self.respond(200)
        elif self.path == "/internal/dashboard-access":
            permitted = (
                self.server.dashboard_owner
                and self.headers.get("Host", "").lower() == self.server.dashboard_host
                and self.headers.get("X-Forwarded-Proto") == "https"
                and self.headers.get("Tailscale-User-Login", "").casefold() == self.server.dashboard_owner
            )
            self.send_response(204 if permitted else 403)
            self.end_headers()
        elif self.path == API + "session":
            expiry = self.server.sessions.get(self.session_cookie(), 0)
            self.respond(200, signed_in=expiry > time.monotonic())
        elif self.path == "/api/status":
            self.send_json(200, self.server.status_feed.read(admin=False))
        elif self.path == "/api/status/admin":
            expiry = self.server.sessions.get(self.session_cookie(), 0)
            if expiry <= time.monotonic():
                self.send_json(401, {"error": "unauthorized"}, private=True)
            else:
                self.send_json(200, self.server.status_feed.read(admin=True), private=True)
        else:
            self.respond(404)

    def do_POST(self):
        if self.path not in (API + "login", API + "logout"):
            self.respond(404)
            return
        if not self.server.username or self.headers.get("Origin") != self.server.origin:
            self.respond(403)
            return
        if self.path == API + "logout":
            self.server.sessions.pop(self.session_cookie(), None)
            self.respond(200, cookie=("", 0))
            return
        self.login()

    def login(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BODY:
                raise ValueError
            if self.headers.get_content_type() != "application/json":
                raise ValueError
            form = json.loads(self.rfile.read(length))
            username, password = form["username"], form["password"]
            if not isinstance(username, str) or not isinstance(password, str):
                raise ValueError
            if not (0 < len(username) <= 128 and 0 < len(password) <= 256):
                raise ValueError
            digest = password_digest(password, self.server.salt)
        except (KeyError, TypeError, ValueError):
            self.respond(400)
            return

        valid_digest = hmac.compare_digest(self.server.digest, digest)
        if username != self.server.username or not valid_digest:
            self.respond(401)
            return
        self.server.sessions.pop(self.session_cookie(), None)
        token = self.server.issue_session()
        self.respond(200, signed_in=True, cookie=(token, SESSION_SECONDS))


if __name__ == "__main__":
    if sys.argv[1:] == ["hash-password"]:
        password = getpass.getpass("Administrator password: ")
        if not 0 < len(password) <= 256:
            raise SystemExit("The password must contain 1 to 256 characters.")
        salt = secrets.token_bytes(16)
        digest = password_digest(password, salt)
        print(":".join(base64.b64encode(value).decode() for value in (salt, digest)))
    else:
        server = HomeAuth()
        server.status_feed.start()
        server.serve_forever()
