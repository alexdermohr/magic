#!/usr/bin/env python3
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import http.client
import json
import os
from pathlib import Path
import secrets
import socket
import sqlite3
import sys
from urllib.parse import quote
from uuid import uuid4
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parent
IMAGE = "ghcr.io/witchesofthehill/manabrew-web@sha256:3ea9cd286144c6163028dc5f77637099ae85e9c167d1dee630c87cef461e6d72"
RUNTIME = os.environ.get("CONTAINER_RUNTIME", "podman")
GATEWAY_IMAGE = "manabrew-commonserver-frontdoor-test:local"


class Backend(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        if self.headers.get("Upgrade", "").lower() == "websocket":
            key = self.headers["Sec-WebSocket-Key"]
            self.send_response(101)
            self.send_header("Upgrade", "websocket")
            self.send_header("Connection", "Upgrade")
            self.send_header("Sec-WebSocket-Accept", base64.b64encode(
                hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()
            ).decode())
            self.end_headers()
            self.server.received = (self.path, self.headers.get("Cookie"), self.headers.get("Authorization"))
            return
        data = json.dumps({
            "path": self.path,
            "cookie": self.headers.get("Cookie"),
            "authorization": self.headers.get("Authorization"),
            "forwarded_proto": self.headers.get("X-Forwarded-Proto"),
        }).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=3600")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.end_headers()
        self.wfile.write(data)


class UnixHTTP(http.client.HTTPConnection):
    def __init__(self, path):
        super().__init__("magic.commonthing.net", timeout=5)
        self.path = str(path)

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(5)
        self.sock.connect(self.path)


def request(sock, path, headers=None):
    connection = UnixHTTP(sock)
    try:
        connection.request("GET", path, headers=headers or {})
        response = connection.getresponse()
        return response.status, dict(response.getheaders()), response.read()
    finally:
        connection.close()


def check_reports(directory, gateway=None, session=None):
    private = directory / ".local/share/manabrew-commonserver/report-inbox"
    private.mkdir(parents=True, mode=0o700)
    endpoint = directory / "socket/reports.sock"
    request_id = str(uuid4())
    data = "Test – Runde 20 🃏".encode()
    origin = "https://magic.commonthing.net"

    def post(body, key=request_id, cookie=session, site=origin):
        client = UnixHTTP(gateway or endpoint)
        headers = {"Content-Type": "text/plain;charset=UTF-8", "Origin": site,
                   "X-Report-Id": key}
        if cookie:
            headers["Cookie"] = cookie
        try:
            client.request("POST", "/__bug-report", body=body, headers=headers)
            response = client.getresponse()
            return response.status, response.read()
        finally:
            client.close()

    image = os.urandom(3 * 1024 * 1024)

    def attach(body, index="1", key=request_id, cookie=session, site=origin):
        client = UnixHTTP(gateway or endpoint)
        headers = {"Content-Type": "image/png", "Origin": site, "X-Report-Id": key,
                   "X-Attachment-Index": index,
                   "X-Attachment-Name": quote("../Bildschirmfoto 🃏.png", safe="")}
        if cookie:
            headers["Cookie"] = cookie
        try:
            client.request("POST", "/__bug-report/attachment", body=body, headers=headers)
            response = client.getresponse()
            return response.status, response.read()
        finally:
            client.close()

    if gateway:
        assert attach(b"x", cookie=None)[0] == 401
        assert attach(b"x", site="https://other.commonthing.net")[0] == 403
        assert request(gateway, "/__bug-report/attachment", {"Cookie": session})[0] == 405
        assert post(data, cookie=None)[0] == 401
        assert post(data, site="https://other.commonthing.net")[0] == 403
        assert request(gateway, "/__bug-report", {"Cookie": session})[0] == 405

    with socket.socket(socket.AF_UNIX) as listener:
        listener.bind(str(endpoint))
        listener.listen()
        listener.settimeout(8)

        def serve():
            for _ in range(12):
                connection, _ = listener.accept()
                with connection:
                    subprocess.run([sys.executable, "-IB", str(ROOT / "bug-report.py")],
                                   stdin=connection, env={**os.environ, "HOME": str(directory)},
                                   check=True, timeout=10)

        with ThreadPoolExecutor(max_workers=1) as pool:
            worker = pool.submit(serve)
            assert post(data) == (201, request_id.encode())
            assert post(data) == (200, request_id.encode())
            assert post(b"different")[0] == 409
            assert post(data, key="invalid")[0] == 400
            assert post(b"  ")[0] == 400
            assert post(b"bad-utf8-\xff")[0] == 400
            assert attach(image) == (201, f"{request_id}/1".encode())
            assert attach(image) == (200, f"{request_id}/1".encode())
            assert attach(b"different")[0] == 409
            assert attach(image, key=str(uuid4()))[0] == 404
            assert attach(b"x", index="6")[0] == 400
            assert attach(b"")[0] == 413
            worker.result(timeout=20)
    stored = private / "attachments" / f"{request_id}-1"
    assert [path.name for path in stored.parent.iterdir()] == [stored.name]
    assert stored.read_bytes() == image
    assert stored.stat().st_mode & 0o777 == 0o600
    assert stored.parent.stat().st_mode & 0o777 == 0o700
    db_path = private / "reports.sqlite3"
    assert db_path.stat().st_mode & 0o777 == 0o600
    db = sqlite3.connect(db_path)
    try:
        assert db.execute("SELECT id, report FROM reports").fetchall() == [(request_id, data.decode())]
        assert db.execute("SELECT report_id, position, name, type, size, sha256 FROM attachments"
                          ).fetchall() == [(request_id, 1, "../Bildschirmfoto 🃏.png", "image/png",
                                            len(image), hashlib.sha256(image).hexdigest())]
    finally:
        db.close()
    print("PASS: private report and attachment write, retry, conflict, input validation and durable readback")


def run():
    subprocess.run([RUNTIME, "build", "--network", "none", "-t", GATEWAY_IMAGE, str(ROOT)], check=True)
    fixture_password = secrets.token_urlsafe(24)
    fixture_cookie = secrets.token_hex(32)
    digest = subprocess.run(
        [RUNTIME, "run", "--rm", "-i", "--network", "none", "--entrypoint", "caddy",
         IMAGE, "hash-password", "--bcrypt-cost", "10"],
        input=fixture_password + "\n", text=True, capture_output=True, check=True,
    ).stdout.strip()
    backend = ThreadingHTTPServer(("127.0.0.1", 0), Backend)
    worker = threading.Thread(target=backend.serve_forever, daemon=True)
    worker.start()
    try:
        with tempfile.TemporaryDirectory(prefix="manabrew-frontdoor-test-") as directory:
            directory = Path(directory)
            config = directory / "fixture.env"
            config.write_text(
                "MANABREW_ACCESS_HASH=" + digest + "\n"
                "MANABREW_ACCESS_COOKIE=" + fixture_cookie + "\n"
                "MANABREW_WEB_UPSTREAM=127.0.0.1:" + str(backend.server_port) + "\n"
                "MANABREW_RELAY_UPSTREAM=127.0.0.1:" + str(backend.server_port) + "\n"
            )
            config.chmod(0o600)
            socket_dir = directory / "socket"
            socket_dir.mkdir()
            name = "manabrew-frontdoor-test-" + secrets.token_hex(5)
            command = [
                RUNTIME, "run", "--name", name, "-d", "--network", "host",
                "--cpus", "0.5", "--memory", "256m", "--pids-limit", "128",
                "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
                "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m",
                "-v", str(ROOT / "Caddyfile") + ":/etc/caddy/Caddyfile:ro",
                "-v", str(ROOT / "entrypoint.sh") + ":/usr/local/bin/manabrew-frontdoor:ro",
                "-v", str(socket_dir) + ":/run/manabrew-frontdoor",
                "--entrypoint", "/bin/sh",
            ]
            if RUNTIME == "podman":
                command.extend(["--userns=keep-id", "--user", f"{os.getuid()}:{os.getgid()}"])
            else:
                command.extend(["--user", f"{os.getuid()}:{os.getgid()}"])
            sock = socket_dir / "http.sock"
            try:
                subprocess.run(command + ["--env-file", str(config), GATEWAY_IMAGE,
                    "/usr/local/bin/manabrew-frontdoor"], check=True, capture_output=True)
                for _ in range(50):
                    if sock.is_socket():
                        break
                    time.sleep(0.2)
                if not sock.is_socket():
                    logs = subprocess.run([RUNTIME, "logs", name], capture_output=True, text=True)
                    diagnostic = (logs.stdout + logs.stderr).replace(fixture_cookie, "[fixture]").replace(digest, "[fixture]").replace(fixture_password, "[fixture]")
                    raise AssertionError("gateway did not start: " + diagnostic[-4000:])
                assert sock.stat().st_mode & 0o777 == 0o660
                for path in ("/offline-assets.json", "/personal-decks.json", "/config.js", "/api/auth/providers", "/__relay"):
                    status, headers, _ = request(sock, path)
                    assert status == 401 and headers["X-Manabrew-Site-Access"] == "required", path
                for path in ("/offline-setup.html", "/offline-sw.js", "/deck-storage-codec.js"):
                    status, headers, body = request(sock, path, {"Cookie": "app_cookie=private", "Authorization": "Bearer private"})
                    assert status == 200 and headers["Cache-Control"] == "private, no-store" and "Set-Cookie" not in headers, path
                    assert not json.loads(body)["cookie"] and not json.loads(body)["authorization"]
                    assert request(sock, path, {"Accept": "text/html"})[0] == 303, path
                    assert request(sock, path + "/../config.js")[0] == 401, path
                status, headers, _ = request(sock, "/", {"Accept": "text/html"})
                assert status == 303 and headers["Location"] == "/auth/manabrew-access"
                status, headers, _ = request(sock, "/auth/manabrew-access")
                assert status == 401 and "Set-Cookie" not in headers
                status, headers, _ = request(sock, "/auth/manabrew-access", {"Authorization": "Basic " + base64.b64encode(b"player:invalid-test-value").decode()})
                assert status == 401 and "Set-Cookie" not in headers
                assert "Www-Authenticate" in headers
                status, headers, _ = request(sock, "/auth/manabrew-access", {"X-Manabrew-Login": "form", "Authorization": "Basic " + base64.b64encode(b"player:invalid-test-value").decode()})
                assert status == 401 and "Set-Cookie" not in headers and "Www-Authenticate" not in headers
                authorization = "Basic " + base64.b64encode(("player:" + fixture_password).encode()).decode()
                status, headers, _ = request(sock, "/auth/manabrew-access", {"Authorization": authorization})
                assert status == 303 and headers.get("Location") == "/offline-setup.html", (status, list(headers), headers.get("Location"))
                cookie = headers["Set-Cookie"]
                assert all(flag in cookie for flag in ("Secure", "HttpOnly", "SameSite=Lax", "Path=/"))
                session = cookie.split(";", 1)[0]
                assert session == "__Host-manabrew_access=" + fixture_cookie
                check_reports(directory, sock, session)
                for invalid in ("x" + session, session + "x", "__Host-manabrew_access="):
                    assert request(sock, "/offline-assets.json", {"Cookie": invalid})[0] == 401
                status, headers, body = request(sock, "/offline-setup.html", {
                    "Cookie": session + "; app_cookie=keep", "Authorization": authorization})
                assert status == 200 and headers["Cache-Control"] == "private, no-store"
                assert headers["Set-Cookie"] == cookie
                assert "Set-Cookie" not in request(sock, "/config.js", {"Cookie": session})[1]
                assert headers["Cross-Origin-Opener-Policy"] == "same-origin"
                assert headers["Cross-Origin-Embedder-Policy"] == "require-corp"
                data = json.loads(body)
                assert fixture_cookie not in (data["cookie"] or "")
                assert "app_cookie=keep" in data["cookie"]
                assert not data["authorization"]
                assert data["forwarded_proto"] == "https"
                status, _, body = request(sock, "/api/auth/providers", {
                    "Cookie": session, "Authorization": "Bearer fixture-token"})
                assert status == 200 and json.loads(body)["authorization"] == "Bearer fixture-token"
                assert request(sock, "/__relay", {"Cookie": session, "Origin": "https://other.commonthing.net"})[0] == 403
                assert request(sock, "/__relay", {"Cookie": session})[0] == 403
                with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as ws:
                    ws.settimeout(5)
                    ws.connect(str(sock))
                    key = base64.b64encode(os.urandom(16)).decode()
                    ws.sendall((f"GET /__relay HTTP/1.1\r\nHost: magic.commonthing.net\r\n"
                        f"Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\n"
                        f"Sec-WebSocket-Key: {key}\r\nOrigin: https://magic.commonthing.net\r\nCookie: {session}\r\nAuthorization: {authorization}\r\n\r\n").encode())
                    line = ws.recv(4096).split(b"\r\n", 1)[0]
                    assert b" 101 " in line
                assert backend.received == ("/", None, None)
                print("PASS: anonymous denial, login, cookie attributes, cache and isolation headers, upstream credential stripping, authenticated WebSocket")
                limits = subprocess.check_output(
                    [RUNTIME, "exec", name, "cat", "/sys/fs/cgroup/cpu.max",
                     "/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/pids.max"],
                    text=True).splitlines()
                quota, period = map(int, limits[0].split())
                assert quota / period == 0.5, limits
                assert int(limits[1]) == 256 * 1024 * 1024, limits
                assert int(limits[2]) == 128, limits
                def bad_login(index):
                    credential = base64.b64encode(f"player:invalid-{index}".encode()).decode()
                    return request(sock, "/auth/manabrew-access",
                                   {"Authorization": "Basic " + credential})[0]
                with ThreadPoolExecutor(max_workers=4) as pool:
                    assert list(pool.map(bad_login, range(8))) == [401] * 8
                print("PASS: invalid-login burst denied with effective CPU, memory and PID limits")
                contender = name + "-contender"
                foreground = [contender if arg == name else arg for arg in command if arg != "-d"]
                try:
                    result = subprocess.run(foreground + ["--env-file", str(config), GATEWAY_IMAGE,
                        "/usr/local/bin/manabrew-frontdoor"], capture_output=True, timeout=15)
                    assert result.returncode != 0
                    assert b"socket writer already active" in result.stderr, result.stderr
                    assert request(sock, "/config.js")[0] == 401
                finally:
                    subprocess.run([RUNTIME, "rm", "-f", contender], capture_output=True)
                observer = name + "-observer"
                try:
                    observe = [RUNTIME, "run", "--name", observer, "-d", "--network", "none",
                               "-v", str(socket_dir) + ":/socket:ro", "--entrypoint", "/bin/sh"]
                    if RUNTIME == "podman":
                        observe.extend(["--userns=keep-id", "--user", f"{os.getuid()}:{os.getgid()}"])
                    else:
                        observe.extend(["--user", f"{os.getuid()}:{os.getgid()}"])
                    subprocess.run(observe + [IMAGE, "-c", "sleep 120"], check=True, capture_output=True)
                    probe = [RUNTIME, "exec", observer, "curl", "--silent", "--max-time", "2",
                             "--unix-socket", "/socket/http.sock", "--output", "/dev/null",
                             "--write-out", "%{http_code}", "http://localhost/config.js"]
                    assert subprocess.check_output(probe, text=True) == "401"
                    subprocess.run([RUNTIME, "restart", name], check=True, capture_output=True)
                    for _ in range(50):
                        result = subprocess.run(probe, capture_output=True, text=True)
                        if result.returncode == 0 and result.stdout == "401":
                            break
                        time.sleep(0.2)
                    else:
                        raise AssertionError("persistent directory mount did not reconnect after restart")
                    assert request(sock, "/config.js", {"Cookie": session})[0] == 200
                finally:
                    subprocess.run([RUNTIME, "rm", "-f", observer], capture_output=True)
                print("PASS: competing writer rejected and persistent read-only directory mount survives restart")

            finally:
                subprocess.run([RUNTIME, "rm", "-f", name], capture_output=True)
            if sock.is_socket():
                sock.unlink()
            foreground = [argument for argument in command if argument != "-d"]
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as external:
                external.bind(str(sock))
                sock.chmod(0o660)
                external.listen(4)
                try:
                    result = subprocess.run(foreground + ["--env-file", str(config), GATEWAY_IMAGE,
                        "/usr/local/bin/manabrew-frontdoor"], capture_output=True, timeout=15)
                    assert result.returncode != 0
                    assert b"existing socket is not proven stale" in result.stderr
                    assert sock.is_socket(), "active external socket must not be deleted"
                finally:
                    subprocess.run([RUNTIME, "rm", "-f", name], capture_output=True)
            try:
                subprocess.run(command + ["--env-file", str(config), GATEWAY_IMAGE,
                    "/usr/local/bin/manabrew-frontdoor"], check=True, capture_output=True)
                for _ in range(50):
                    try:
                        if request(sock, "/config.js")[0] == 401:
                            break
                    except OSError:
                        pass
                    time.sleep(0.2)
                else:
                    raise AssertionError("gateway did not recover explicitly refused socket")
            finally:
                subprocess.run([RUNTIME, "rm", "-f", name], capture_output=True)
            print("PASS: unmanaged active socket preserved, refused stale socket recovered")
            if sock.is_socket():
                sock.unlink()
            try:
                result = subprocess.run(foreground + [GATEWAY_IMAGE, "/usr/local/bin/manabrew-frontdoor"], capture_output=True, timeout=15)
                assert result.returncode != 0, "missing credentials must fail closed"
                assert not sock.exists()
                assert b"missing or invalid access hash" in result.stderr
            finally:
                subprocess.run([RUNTIME, "rm", "-f", name], capture_output=True)
            print("PASS: missing access configuration fails closed")
    finally:
        backend.shutdown()
        backend.server_close()


if __name__ == "__main__":
    if sys.argv[1:] == ["--reports-only"]:
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            (directory / "socket").mkdir()
            check_reports(directory)
    else:
        run()
