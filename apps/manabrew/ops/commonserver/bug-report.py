"""One authenticated POST per systemd socket connection. No read API."""
from contextlib import closing
from http.server import BaseHTTPRequestHandler
from pathlib import Path
import os
import socket
import sqlite3
from uuid import UUID

INBOX = Path.home() / ".local/share/manabrew-commonserver/report-inbox"
MAX_BYTES = 16384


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


class Report(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def reply(self, status, data=b""):
        self.send_response_only(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if self.path != "/__bug-report":
            return self.reply(404)
        if self.headers.get("Origin") != "https://magic.commonthing.net":
            return self.reply(403)
        if self.headers.get_content_type() != "text/plain" or "Content-Type" not in self.headers:
            return self.reply(415)
        if "Transfer-Encoding" in self.headers or len(self.headers.get_all("Content-Length", [])) != 1:
            return self.reply(400)
        key = self.headers.get("X-Report-Id", "")
        try:
            if str(UUID(key, version=4)) != key:
                return self.reply(400)
            length = int(self.headers["Content-Length"])
            if not 0 < length <= MAX_BYTES:
                return self.reply(413)
            data = self.rfile.read(length)
            report = data.decode("utf-8").strip()
            if len(data) != length or not report or "\x00" in report:
                return self.reply(400)
        except ValueError:
            return self.reply(400)
        try:
            status = store(self.server, key, report)
        except sqlite3.Error:
            return self.reply(503)
        self.reply(status, key.encode("ascii") if status in (200, 201) else b"")


if __name__ == "__main__":
    os.umask(0o077)
    with socket.socket(fileno=0) as connection:
        connection.settimeout(8)
        Report(connection, ("local", 0), INBOX)
