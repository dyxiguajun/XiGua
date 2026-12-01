"""Store reviewed wallpaper metadata. Images stay on their original host."""

import re
import sqlite3
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit


API = "/api/wallpapers"
MAX_REVIEW_BODY = 8192
ID = re.compile(r"[a-f0-9]{64}")
LICENSE = re.compile(r"(?:CC BY(?:-SA)? [1-4]\.0|CC0|Public domain)", re.IGNORECASE)
AUDIENCES = {"public", "sensitive"}
FIELDS = ("id", "audience", "url", "title", "source", "author", "license", "licenseUrl", "layout")


def https_url(value, *hosts):
    if not isinstance(value, str) or not 0 < len(value) <= 1600:
        raise ValueError("invalid URL")
    url = urlsplit(value)
    if (url.scheme != "https" or url.netloc.lower() not in hosts
            or not url.path.startswith("/") or url.query or url.fragment):
        raise ValueError("invalid URL")
    return value


def review_text(value):
    if not isinstance(value, str) or not 0 < len(value.strip()) <= 180:
        raise ValueError("missing attribution")
    return " ".join(value.split())


def approved_record(form):
    url = https_url(form["url"], "upload.wikimedia.org", "thumb.wikimedia.org")
    source = https_url(form["source"], "commons.wikimedia.org")
    license_url = https_url(form["licenseUrl"], "creativecommons.org")
    license_name = review_text(form["license"])
    if (not urlsplit(url).path.startswith("/wikipedia/commons/")
            or not urlsplit(source).path.startswith("/wiki/File:")
            or not LICENSE.fullmatch(license_name) or form["layout"] not in ("pc", "pe")):
        raise ValueError("unverified source, license or layout")
    return (
        form["id"], form["audience"], url, review_text(form["title"]), source,
        review_text(form["author"]), license_name, license_url, form["layout"],
    )


class WallpaperReviews:
    def __init__(self, filename):
        self.filename = Path(filename) if filename else None

    def items(self, audience=None):
        if not self.filename or not self.filename.is_file():
            return []
        with closing(sqlite3.connect(self.filename, timeout=2)) as db:
            db.row_factory = sqlite3.Row
            columns = ", ".join(FIELDS)
            if audience:
                rows = db.execute(f"SELECT {columns} FROM review WHERE audience = ? ORDER BY updated DESC", (audience,))
            else:
                rows = db.execute(f"SELECT {columns} FROM review ORDER BY updated DESC")
            return [dict(row) for row in rows]

    def change(self, form):
        if not isinstance(form, dict) or not isinstance(form.get("id"), str) or not ID.fullmatch(form["id"]):
            raise ValueError("invalid image digest")
        audience = form.get("audience")
        if audience not in ("remove", "public", "sensitive"):
            raise ValueError("invalid review decision")
        record = approved_record(form) if audience in AUDIENCES else None

        with closing(sqlite3.connect(self.filename, timeout=2)) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS review (
                id TEXT PRIMARY KEY, audience TEXT NOT NULL, url TEXT NOT NULL,
                title TEXT NOT NULL, source TEXT NOT NULL, author TEXT NOT NULL,
                license TEXT NOT NULL, licenseUrl TEXT NOT NULL, layout TEXT NOT NULL,
                updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )""")
            if audience == "remove":
                db.execute("DELETE FROM review WHERE id = ?", (form["id"],))
                return
            limit = db.execute("SELECT COUNT(*) FROM review WHERE id <> ?", (form["id"],)).fetchone()[0]
            if limit >= 128:
                raise ValueError("review library is full")
            db.execute("""INSERT OR REPLACE INTO review
                (id, audience, url, title, source, author, license, licenseUrl, layout)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""", record)