"""One authenticated POST per systemd socket connection. No read API."""
from contextlib import closing
import hashlib
from http.server import BaseHTTPRequestHandler
from pathlib import Path
import os
import shutil
import socket
import sqlite3
import tempfile
from urllib.parse import unquote
from uuid import UUID

INBOX = Path.home() / ".local/share/manabrew-commonserver/report-inbox"
MAX_BYTES = 16384
MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024
MAX_ATTACHMENTS = 5
MIN_FREE_BYTES = 20 * 1024 ** 3


def store(directory, key, report):
    with closing(sqlite3.connect(directory / "reports.sqlite3", timeout=3)) as db:
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""CREATE TABLE IF NOT EXISTS reports (
                id TEXT PRIMARY KEY, received_utc TEXT DEFAULT CURRENT_TIMESTAMP,
                report TEXT NOT NULL)""")
            previous = db.execute("SELECT report FROM reports WHERE id=?", (key,)).fetchone()
            if previous is not None:
                return 200 if previous[0] == report else 409
            if db.execute("SELECT count(*) FROM reports").fetchone()[0] >= 5000:
                return 507
            db.execute("INSERT INTO reports(id,report) VALUES (?,?)", (key, report))
    return 201


def store_attachment(directory, key, index, name, media_type, source, length):
    files = directory / "attachments"
    files.mkdir(mode=0o700, exist_ok=True)
    if shutil.disk_usage(files).free - length < MIN_FREE_BYTES:
        return 507
    descriptor, partial = tempfile.mkstemp(prefix="partial-", dir=files)
    try:
        digest = hashlib.sha256()
        with os.fdopen(descriptor, "wb") as output:
            remaining = length
            while remaining:
                chunk = source.read(min(remaining, 1 << 16))
                if not chunk:
                    return 400
                digest.update(chunk)
                output.write(chunk)
                remaining -= len(chunk)
            output.flush()
            os.fsync(output.fileno())
        with closing(sqlite3.connect(directory / "reports.sqlite3", timeout=3)) as db:
            with db:
                db.execute("BEGIN IMMEDIATE")
                db.execute("""CREATE TABLE IF NOT EXISTS attachments (
                    report_id TEXT NOT NULL, position INTEGER NOT NULL,
                    received_utc TEXT DEFAULT CURRENT_TIMESTAMP, name TEXT NOT NULL,
                    type TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
                    PRIMARY KEY (report_id, position))""")
                previous = db.execute(
                    "SELECT sha256 FROM attachments WHERE report_id=? AND position=?",
                    (key, index)).fetchone()
                if previous is not None:
                    return 200 if previous[0] == digest.hexdigest() else 409
                if db.execute("SELECT 1 FROM sqlite_master WHERE name='reports'").fetchone() is None \
                        or db.execute("SELECT 1 FROM reports WHERE id=?", (key,)).fetchone() is None:
                    return 404
                db.execute("INSERT INTO attachments(report_id,position,name,type,size,sha256)"
                           " VALUES (?,?,?,?,?,?)",
                           (key, index, name, media_type, length, digest.hexdigest()))
                os.replace(partial, files / f"{key}-{index}")
        return 201
    finally:
        Path(partial).unlink(missing_ok=True)


class Report(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def reply(self, status, data=b""):
        self.send_response_only(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if data:
            self.wfile.write(data)

    def do_POST(self):
        if self.path not in ("/__bug-report", "/__bug-report/attachment"):
            return self.reply(404)
        if self.headers.get("Origin") != "https://magic.commonthing.net":
            return self.reply(403)
        if "Transfer-Encoding" in self.headers or len(self.headers.get_all("Content-Length", [])) != 1:
            return self.reply(400)
        key = self.headers.get("X-Report-Id", "")
        try:
            if str(UUID(key, version=4)) != key:
                return self.reply(400)
            length = int(self.headers["Content-Length"])
            if self.path == "/__bug-report":
                status, receipt = self.receive_report(key, length)
            else:
                status, receipt = self.receive_attachment(key, length)
        except ValueError:
            return self.reply(400)
        except (sqlite3.Error, OSError):
            return self.reply(503)
        self.reply(status, receipt.encode("ascii") if status in (200, 201) else b"")

    def receive_report(self, key, length):
        if self.headers.get_content_type() != "text/plain" or "Content-Type" not in self.headers:
            return 415, ""
        if not 0 < length <= MAX_BYTES:
            return 413, ""
        data = self.rfile.read(length)
        report = data.decode("utf-8").strip()
        if len(data) != length or not report or "\x00" in report:
            return 400, ""
        return store(self.server, key, report), key

    def receive_attachment(self, key, length):
        if not 0 < length <= MAX_ATTACHMENT_BYTES:
            return 413, ""
        index = int(self.headers.get("X-Attachment-Index", ""))
        if not 1 <= index <= MAX_ATTACHMENTS:
            return 400, ""
        name = "".join(filter(str.isprintable, unquote(self.headers.get("X-Attachment-Name", ""))))
        return (store_attachment(self.server, key, index, name[:200],
                                 self.headers.get_content_type(), self.rfile, length),
                f"{key}/{index}")


if __name__ == "__main__":
    os.umask(0o077)
    with socket.socket(fileno=0) as connection:
        connection.settimeout(20)
        Report(connection, ("local", 0), INBOX)
