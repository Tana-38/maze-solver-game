"""Tests for web/server.py: page routes and handling of malformed HTTP requests.

Owner: Role 4: Game Logic & Integration.

A real server runs on a free local port; requests that a well-behaved client
cannot produce are written to the socket by hand.
"""

import http.client
import json
import socket
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from typing import Iterator

import pytest

from web import server

ROOT = Path(__file__).resolve().parent.parent


class QuietHandler(server.Handler):
    """The real handler without request logging."""

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        """Keep the test output clean."""


@pytest.fixture(scope="module")
def port() -> Iterator[int]:
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield httpd.server_address[1]
    httpd.shutdown()
    httpd.server_close()


def get(port: int, path: str) -> tuple[int, dict, bytes]:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    try:
        connection.request("GET", path)
        response = connection.getresponse()
        return response.status, dict(response.getheaders()), response.read()
    finally:
        connection.close()


def raw(port: int, request: bytes) -> tuple[int, dict]:
    """Send bytes as they are and return the status and decoded JSON body."""
    with socket.create_connection(("127.0.0.1", port), timeout=10) as sock:
        sock.sendall(request)
        data = b""
        while chunk := sock.recv(4096):
            data += chunk
    head, _, body = data.partition(b"\r\n\r\n")
    return int(head.split()[1]), json.loads(body)


def post(port: int, body: bytes, length: str | None = None) -> tuple[int, dict]:
    length = str(len(body)) if length is None else length
    head = f"POST /api/games HTTP/1.1\r\nHost: x\r\nContent-Length: {length}\r\n\r\n"
    return raw(port, head.encode("latin-1") + body)


@pytest.mark.parametrize("path", ["/learn", "/learn.html", "/learn?from=home"])
def test_learn_routes_serve_the_learn_page(port: int, path: str) -> None:
    """Both spellings of the learn route return web/static/learn.html."""
    status, headers, body = get(port, path)
    assert status == 200
    assert headers["Content-Type"].startswith("text/html")
    assert body == (server.STATIC_DIR / "learn.html").read_bytes()


def test_learn_with_trailing_slash_redirects(port: int) -> None:
    """/learn/ would break the page's relative URLs, so it redirects to /learn."""
    status, headers, _ = get(port, "/learn/")
    assert status == 307 and headers["Location"] == "/learn"


@pytest.mark.parametrize("path", ["/", "/index.html"])
def test_home_routes(port: int, path: str) -> None:
    """The main page is served and links to the learn page."""
    status, _, body = get(port, path)
    assert status == 200 and b'href="learn.html"' in body


@pytest.mark.parametrize(
    "path",
    ["/nope", "/learn.htm", "/../server.py", "/%2e%2e/server.py", "/" + "a" * 5000,
     "/\\\\host\\share\\x", "/C:/Windows/win.ini", "/css"],
)
def test_unknown_or_hostile_paths_are_404(port: int, path: str) -> None:
    """Nothing outside web/static is served, and odd paths never drop the connection."""
    assert get(port, path)[0] == 404


@pytest.mark.parametrize("length", ["abc", "-1", "-100", "1.5", "+4", "0x10", "\u00b2"])
def test_bad_content_length_is_400(port: int, length: str) -> None:
    """A Content-Length that is not a plain number is refused without waiting for a body."""
    status, data = post(port, b"", length)
    assert status == 400 and "Content-Length" in data["error"]


@pytest.mark.parametrize("length", ["16385", "999999999999", "9" * 5000])
def test_oversized_body_is_413(port: int, length: str) -> None:
    """The size limit applies before any of the body is read."""
    assert post(port, b"", length)[0] == 413


@pytest.mark.parametrize(
    "body",
    [b"{", b"\xff\xfe\x00", b"[" * 8000, b'{"seed":' + b"9" * 6000 + b"}", b"[1,2]", b'"text"',
     b'{"seed": Infinity}', b'{"seed": NaN}', b'{"difficulty":"custom","rows":1e999}'],
)
def test_bad_bodies_are_400(port: int, body: bytes) -> None:
    """Broken, non-UTF-8, deeply nested or odd JSON gets a JSON error, not a dropped connection."""
    status, data = post(port, body)
    assert status == 400 and data["error"]


def test_vercel_rewrites_match_the_local_routes() -> None:
    """vercel.json sends the page routes to the same static files."""
    config = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
    rewrites = {r["source"]: r["destination"] for r in config["rewrites"]}
    assert rewrites["/learn"] == rewrites["/learn.html"] == "/web/static/learn.html"
    assert rewrites["/"] == rewrites["/index.html"] == "/web/static/index.html"
    assert config["trailingSlash"] is False
