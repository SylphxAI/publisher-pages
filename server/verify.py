#!/usr/bin/env python3
"""Build, prove, and live-TCP-verify the zero-C, zero-libc pure-Silex static server."""
import argparse
import concurrent.futures
import hashlib
import os
import re
import signal
import socket
import struct
import subprocess
import tempfile
import time
from pathlib import Path

SXPK_MAGIC = 0x4B505853
SXPK_HEADER_BYTES = 32
SXPK_ENTRY_BYTES = 64

CTYPES = {
    ".html": 0, ".htm": 0, ".css": 1, ".js": 2, ".mjs": 2, ".json": 3,
    ".svg": 4, ".png": 5, ".webp": 6, ".ico": 7, ".woff2": 8, ".woff": 9,
    ".txt": 10, ".webmanifest": 11, ".xml": 12, ".jpg": 14, ".jpeg": 14, ".wasm": 15,
}
CATALOG_RE = re.compile(r"^/apps(?:/(?:de|es|fr|ja|ko|pt-br|zh-hans|zh-hant))?$")
CATALOG_HTML_RE = re.compile(r"^/apps(?:/(?:de|es|fr|ja|ko|pt-br|zh-hans|zh-hant))?/index\.html$")
LANDING_RE = re.compile(r"^/apps/(?:zh-hant/)?(?:number-grove|vozzy)$")
WK_RE = re.compile(r"^/\.well-known/(?:apple-app-site-association|assetlinks\.json)$")


def run(cmd, **kw):
    p = subprocess.run(cmd, text=True, capture_output=True, **kw)
    if p.returncode != 0:
        raise RuntimeError(f"cmd failed ({p.returncode}): {cmd}\nstdout:\n{p.stdout}\nstderr:\n{p.stderr}")
    return p


def pack_files(files: dict[str, bytes], out_path: Path) -> dict[str, str]:
    route_items = []
    etags = {}
    asset_blobs = []
    cursor = 0
    raw_by_rel = {}
    for rel in sorted(files):
        body = files[rel]
        digest = hashlib.sha256(body).hexdigest()[:16]
        etag = f'"{digest}"'
        raw_by_rel[rel] = (body, etag, CTYPES.get(Path(rel).suffix.lower(), 13))
        if rel == "apple-app-site-association" or rel.endswith("/apple-app-site-association"):
            raw_by_rel[rel] = (body, etag, 3)
        if rel.endswith("/index.html"):
            route_items.append(("/" + rel[: -len("/index.html")], rel))
            route_items.append(("/" + rel, rel))
        else:
            route_items.append(("/" + rel, rel))
        etags["/" + rel] = etag
        if rel.endswith("/index.html"):
            etags["/" + rel[: -len("/index.html")]] = etag

    route_items.sort(key=lambda x: x[0].encode("utf-8"))
    data_start = SXPK_HEADER_BYTES + len(route_items) * SXPK_ENTRY_BYTES
    cursor = data_start
    chunks = []

    def append(b: bytes) -> int:
        nonlocal cursor
        off = cursor
        chunks.append(b)
        cursor += len(b)
        return off

    def align8():
        pad = (8 - (cursor & 7)) & 7
        if pad:
            append(b"\x00" * pad)

    offs = {}
    for rel in sorted(raw_by_rel):
        body, etag, _ = raw_by_rel[rel]
        align8()
        eoff = append(etag.encode("ascii"))
        align8()
        boff = append(body)
        offs[rel] = (boff, len(body), eoff, len(etag))

    table = bytearray()
    nf_idx = 0xFFFFFFFFFFFFFFFF
    for idx, (route, rel) in enumerate(route_items):
        if route == "/apps/404.html":
            nf_idx = idx
        rb = route.encode("utf-8")
        poff = append(rb)
        boff, blen, eoff, elen = offs[rel]
        _, _, ctype = raw_by_rel[rel]
        is_cat = bool(CATALOG_RE.match(route) or CATALOG_HTML_RE.match(route))
        is_idx = route == "/apps/index.json"
        flags = 0
        if is_cat or is_idx:
            flags |= 1
        if WK_RE.match(route) or route.startswith("/apps/_assets/"):
            flags |= 2
        elif not is_cat and not is_idx and route != "/apps/404.html":
            flags |= 4
        if CATALOG_RE.match(route) or LANDING_RE.match(route):
            flags |= 8
        if is_idx:
            flags |= 16 | 32
        table += struct.pack(
            "<IIQQQIII20x", poff, len(rb), boff, blen, eoff, elen, ctype, flags
        )
    hdr = struct.pack("<IIIIQQ", SXPK_MAGIC, 1, len(route_items), 0, nf_idx, cursor)
    out_path.write_bytes(hdr + bytes(table) + b"".join(chunks))
    return etags


def recv_http(sock: socket.socket, expect_body: bool = True) -> tuple[str, dict[str, str], bytes, bytes]:
    buf = b""
    while b"\r\n\r\n" not in buf:
        chunk = sock.recv(65536)
        if not chunk:
            raise AssertionError(f"EOF before headers: {buf!r}")
        buf += chunk
    head, rest = buf.split(b"\r\n\r\n", 1)
    lines = head.decode("latin1").split("\r\n")
    status = lines[0]
    hdrs: dict[str, str] = {}
    for line in lines[1:]:
        k, v = line.split(":", 1)
        hdrs[k.strip().lower()] = v.strip()
    cl = int(hdrs["content-length"]) if (expect_body and "content-length" in hdrs) else 0
    while len(rest) < cl:
        chunk = sock.recv(65536)
        if not chunk:
            raise AssertionError(f"EOF in body ({len(rest)}/{cl})")
        rest += chunk
    return status, hdrs, rest[:cl], rest[cl:]


def req_once(port: int, method: str, target: str, extra: dict[str, str] | None = None):
    raw = f"{method} {target} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n"
    for k, v in (extra or {}).items():
        raw += f"{k}: {v}\r\n"
    raw += "\r\n"
    with socket.create_connection(("127.0.0.1", port), timeout=5.0) as s:
        s.sendall(raw.encode("latin1"))
        st, hd, bd, rest = recv_http(s, expect_body=(method != "HEAD"))
        assert rest == b"", f"trailing bytes: {rest!r}"
        return st, hd, bd


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def verify_binary_properties(elf: Path):
    sz = elf.stat().st_size
    assert sz < 20480, f"ELF too big: {sz} B"
    ldd = subprocess.run(["ldd", str(elf)], text=True, capture_output=True)
    assert "not a dynamic executable" in (ldd.stdout + ldd.stderr)
    assert "no dynamic section" in run(["readelf", "-d", str(elf)]).stdout.lower()
    assert "no relocations" in run(["readelf", "-rW", str(elf)]).stdout.lower()
    secs = run(["readelf", "-SW", str(elf)]).stdout
    for forbidden in (" .data ", " .bss ", " .got ", " .plt "):
        assert forbidden not in secs, f"writable section found: {forbidden}"
    return sz


def build_server(server_dir: Path, silexc: str, out_dir: Path) -> Path:
    sx = server_dir / "policy.sx"
    lib_a = out_dir / "libpolicy.a"
    cert = out_dir / "policy.sxcert"
    art = out_dir / "policy.bin"
    elf = out_dir / "publisher-pages-sx"
    print("BUILD_SX:", run([silexc, "build", str(sx), "--target", "x86_64-linux", "--emit", "staticlib", "--prove", "--tv", "-o", str(lib_a)]).stdout.strip())
    print("CERT_EMIT:", run([silexc, "cert", "emit", str(sx), "--target", "x86_64-linux", "-o", str(cert), "--artifact-out", str(art)]).stdout.strip())
    print("CERT_VERIFY:", run([silexc, "cert", "verify", str(art), "--cert", str(cert), "--max-stack", "256"]).stdout.strip())
    objs = []
    for name in ("runtime_x86_64", "http_x86_64", "rodata_x86_64"):
        obj = out_dir / f"{name}.o"
        run(["as", "--64", str(server_dir / f"{name}.s"), "-o", str(obj)])
        objs.append(str(obj))
    run(["ld", "-static", "-nostdlib", "--fatal-warnings", "-z", "noexecstack", "-o", str(elf), *objs, str(lib_a)])
    run(["strip", "--strip-all", str(elf)])
    return elf


def assert_sec_hdrs(hd: dict[str, str], expect_script: str):
    assert hd.get("x-content-type-options") == "nosniff", hd
    assert hd.get("referrer-policy") == "strict-origin-when-cross-origin", hd
    csp = hd.get("content-security-policy", "")
    assert f"script-src {expect_script}" in csp, csp
    assert "default-src 'none'" in csp and "unsafe-" not in csp, csp


def run_live_suite(elf: Path, tmp: Path):
    big_font = bytes((i * 37 + 13) & 0xFF for i in range(524288))
    files: dict[str, bytes] = {
        ".well-known/apple-app-site-association": b'{"applinks":{"apps":[],"details":[]}}',
        ".well-known/assetlinks.json": b'[{"relation":["delegate_permission/common.handle_all_urls"]}]',
        "apps/index.json": b'{"publisher":"Sylphx","apps":[]}',
        "apps/404.html": b"<!doctype html><html><body>404 Not Found</body></html>",
        "apps/_assets/site.css": b"body{margin:0}",
        "apps/_assets/catalog.js": b"console.log('ok')",
        "apps/_assets/brand/fonts/big.woff2": big_font,
        "apps/_assets/icon.png": b"\x89PNG\r\n\x1a\n" + b"0" * 1024,
        "apps/_assets/shot.webp": b"RIFF\x00\x00\x00\x00WEBP",
        "apps/_assets/logo.svg": b"<svg xmlns='http://www.w3.org/2000/svg'/>",
        "apps/_assets/fav.ico": b"\x00\x00\x01\x00",
    }
    for loc in ("", "de/", "es/", "fr/", "ja/", "ko/", "pt-br/", "zh-hans/", "zh-hant/"):
        tag = loc.rstrip("/") or "en"
        files[f"apps/{loc}index.html"] = f'<html lang="{tag}"><body>catalog</body></html>'.encode()
    for p in (
        "apps/number-grove", "apps/number-grove/privacy", "apps/zh-hant/number-grove",
        "apps/vozzy", "apps/vozzy/terms", "apps/zh-hant/vozzy", "apps/zh-hant/vozzy/terms",
    ):
        files[f"{p}/index.html"] = f"<html><body>{p}</body></html>".encode()

    pack = tmp / "dist.pack"
    etags = pack_files(files, pack)

    # Fail-closed CLI and SXPK tamper checks
    assert subprocess.run([str(elf)], capture_output=True).returncode == 64
    assert subprocess.run([str(elf), "99999", str(pack)], capture_output=True).returncode == 64
    assert subprocess.run([str(elf), "127.0.0.1:8080", "/dev/null"], capture_output=True).returncode == 78
    bad_magic = tmp / "bad_magic.pack"
    raw = bytearray(pack.read_bytes()); raw[0] ^= 1; bad_magic.write_bytes(raw)
    assert subprocess.run([str(elf), "127.0.0.1:8080", str(bad_magic)], capture_output=True).returncode == 78
    trunc = tmp / "trunc.pack"
    trunc.write_bytes(pack.read_bytes()[:-1])
    assert subprocess.run([str(elf), "127.0.0.1:8080", str(trunc)], capture_output=True).returncode == 78
    bad_off = tmp / "bad_off.pack"
    raw = bytearray(pack.read_bytes()); struct.pack_into("<Q", raw, 32 + 8, len(raw) + 1); bad_off.write_bytes(raw)
    assert subprocess.run([str(elf), "127.0.0.1:8080", str(bad_off)], capture_output=True).returncode == 78

    port = free_port()
    proc = subprocess.Popen([str(elf), f"127.0.0.1:{port}", str(pack)], stderr=subprocess.PIPE)
    checks = 0
    try:
        for _ in range(50):
            try:
                st, hd, bd = req_once(port, "GET", "/healthz")
                break
            except OSError:
                time.sleep(0.02)
        else:
            raise RuntimeError("server did not start")

        assert st == "HTTP/1.1 200 OK" and bd == b"ok\n" and hd["content-type"] == "text/plain; charset=utf-8"
        assert hd["cache-control"] == "no-transform" and "access-control-allow-origin" not in hd
        assert_sec_hdrs(hd, "'none'"); checks += 1
        st, hd, bd = req_once(port, "HEAD", "/healthz")
        assert st == "HTTP/1.1 200 OK" and bd == b"" and hd["content-length"] == "3"; checks += 1

        # Catalog routes (all 9 locales + query string + ETag 304 weak/strong/list/*)
        swr = "public, max-age=300, stale-while-revalidate=60, no-transform"
        for loc in ("", "/de", "/es", "/fr", "/ja", "/ko", "/pt-br", "/zh-hans", "/zh-hant"):
            route = f"/apps{loc}"
            st, hd, bd = req_once(port, "GET", route + "?ref=home")
            assert st == "HTTP/1.1 200 OK" and hd["cache-control"] == swr and hd["etag"] == etags[route]
            assert "access-control-allow-origin" not in hd
            assert_sec_hdrs(hd, "'self'"); checks += 1
            for inm in (etags[route], f"W/{etags[route]}", f'"old", {etags[route]}', "*"):
                st, hd, bd = req_once(port, "GET", route, {"If-None-Match": inm})
                assert st == "HTTP/1.1 304 Not Modified" and bd == b"" and hd["cache-control"] == swr and hd["etag"] == etags[route]
                assert "content-length" not in hd; checks += 1
            st, hd, bd = req_once(port, "GET", route, {"If-None-Match": '"obsolete"'})
            assert st == "HTTP/1.1 200 OK" and len(bd) > 0; checks += 1

        # /apps/index.json CORS, OPTIONS 204, ETag 304, POST 405
        idx_etag = etags["/apps/index.json"]
        st, hd, bd = req_once(port, "OPTIONS", "/apps/index.json")
        assert st == "HTTP/1.1 204 No Content" and bd == b"" and hd["access-control-allow-origin"] == "*"
        assert hd["access-control-allow-methods"] == "GET, HEAD, OPTIONS"
        assert "stale-while-revalidate" not in hd["cache-control"] and "content-length" not in hd; checks += 1
        st, hd, bd = req_once(port, "GET", "/apps/index.json")
        assert st == "HTTP/1.1 200 OK" and hd["cache-control"] == swr and hd["access-control-allow-origin"] == "*"
        assert hd["content-type"] == "application/json; charset=utf-8" and hd["etag"] == idx_etag
        assert_sec_hdrs(hd, "'none'"); checks += 1
        st, hd, bd = req_once(port, "GET", "/apps/index.json", {"If-None-Match": idx_etag})
        assert st == "HTTP/1.1 304 Not Modified" and hd["cache-control"] == swr and hd["access-control-allow-origin"] == "*"; checks += 1
        st, hd, _ = req_once(port, "POST", "/apps/index.json")
        assert st == "HTTP/1.1 405 Method Not Allowed" and hd["allow"] == "GET, HEAD, OPTIONS"
        assert hd["access-control-allow-origin"] == "*"; checks += 1

        # App landing vs subpage CSP & Cache-Control
        for route in ("/apps/number-grove", "/apps/vozzy", "/apps/zh-hant/number-grove", "/apps/zh-hant/vozzy"):
            st, hd, _ = req_once(port, "GET", route + "?tab=faq")
            assert st == "HTTP/1.1 200 OK", (route, st, hd)
            assert hd["cache-control"] == "max-age=300, no-transform", (route, hd)
            assert_sec_hdrs(hd, "'self'"); checks += 1
        for route in ("/apps/number-grove/privacy", "/apps/zh-hant/vozzy/terms"):
            st, hd, _ = req_once(port, "GET", route)
            assert st == "HTTP/1.1 200 OK", (route, st, hd)
            assert hd["cache-control"] == "max-age=300, no-transform", (route, hd)
            assert_sec_hdrs(hd, "'none'"); checks += 1

        # Well-known & static assets incl. 512 KiB partial-write stress
        for route, ctype in [
            ("/.well-known/apple-app-site-association", "application/json; charset=utf-8"),
            ("/.well-known/assetlinks.json", "application/json; charset=utf-8"),
            ("/apps/_assets/site.css", "text/css; charset=utf-8"),
            ("/apps/_assets/catalog.js", "text/javascript; charset=utf-8"),
            ("/apps/_assets/brand/fonts/big.woff2", "font/woff2"),
            ("/apps/_assets/icon.png", "image/png"),
            ("/apps/_assets/shot.webp", "image/webp"),
            ("/apps/_assets/logo.svg", "image/svg+xml; charset=utf-8"),
            ("/apps/_assets/fav.ico", "image/x-icon"),
        ]:
            st, hd, bd = req_once(port, "GET", route)
            assert st == "HTTP/1.1 200 OK" and hd["content-type"] == ctype
            assert hd["cache-control"] == "max-age=3600, no-transform"
            assert bd == files[route.lstrip("/")], route
            assert_sec_hdrs(hd, "'none'"); checks += 1

        # All 16 Puzzled -> Tryit 301 redirects
        for src, dst in [
            ("/apps/puzzled", "https://tryit.fun/"),
            ("/apps/puzzled/privacy", "https://tryit.fun/privacy"),
            ("/apps/puzzled/terms", "https://tryit.fun/terms"),
            ("/apps/puzzled/support", "https://tryit.fun/support"),
            ("/apps/zh-hant/puzzled", "https://tryit.fun/zh-HK"),
            ("/apps/zh-hant/puzzled/privacy", "https://tryit.fun/zh-HK/privacy"),
            ("/apps/zh-hant/puzzled/terms", "https://tryit.fun/zh-HK/terms"),
            ("/apps/zh-hant/puzzled/support", "https://tryit.fun/zh-HK/support"),
        ]:
            for s in (src, src + "/"):
                st, hd, bd = req_once(port, "GET", s)
                assert st == "HTTP/1.1 301 Moved Permanently" and hd["location"] == dst and bd == b""
                assert hd["cache-control"] == "no-transform"; checks += 1

        # Relative trailing-slash canonicalization
        for src, dst in [("/apps/", "/apps"), ("/apps/number-grove/", "/apps/number-grove"), ("/apps/zh-hant/", "/apps/zh-hant")]:
            st, hd, bd = req_once(port, "GET", src)
            assert st == "HTTP/1.1 301 Moved Permanently" and hd["location"] == dst and bd == b""; checks += 1

        # 404 HTML fallback & 405 & traversal
        for missing in ("/apps/missing.json", "/nope", "/apps/../../etc/passwd"):
            st, hd, bd = req_once(port, "GET", missing)
            assert st == "HTTP/1.1 404 Not Found" and bd == files["apps/404.html"]
            assert hd["cache-control"] == "no-transform"; checks += 1
        for method, route in [("POST", "/healthz"), ("PUT", "/apps"), ("OPTIONS", "/apps"), ("POST", "/apps/puzzled")]:
            st, hd, _ = req_once(port, method, route)
            assert st == "HTTP/1.1 405 Method Not Allowed" and hd["allow"] == "GET, HEAD"; checks += 1

        # Anti-smuggling & malformed request 400 checks
        for raw_req in [
            b"GET /healthz HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\n\r\n",
            b"GET /healthz HTTP/1.1\r\nHost: x\r\nContent-Length: 1\r\nContent-Length: 2\r\n\r\n",
            b"GET /healthz HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\n\r\n",
            b"GET /healthz HTTP/1.1\r\n\r\n",
            b"GET /healthz HTTP/1.1\r\nHost: a\r\nHost: b\r\n\r\n",
            b"GET /healthz HTTP/1.1\r\nHost: x\r\n bad: fold\r\n\r\n",
            b"GET /healthz HTTP/1.1\r\nHost: x\r\nBad : space\r\n\r\n",
            b"GET /healthz HTTP/1.1\r\nHost: x\nX: y\r\n\r\n",
            b"GET /healthz#frag HTTP/1.1\r\nHost: x\r\n\r\n",
            b"GET //evil.com/ HTTP/1.1\r\nHost: x\r\n\r\n",
            b"get /healthz HTTP/1.1\r\nHost: x\r\n\r\n",
            b"GET /healthz HTTP/2.0\r\nHost: x\r\n\r\n",
            b"GET /" + b"a" * 1025 + b" HTTP/1.1\r\nHost: x\r\n\r\n",
        ]:
            with socket.create_connection(("127.0.0.1", port), timeout=5.0) as s:
                s.sendall(raw_req)
                st, hd, _, _ = recv_http(s)
                assert st == "HTTP/1.1 400 Bad Request", (raw_req, st)
                assert hd.get("connection") == "close"; checks += 1

        # Keep-Alive + pipelining + byte-by-byte trickle + HTTP/1.0
        with socket.create_connection(("127.0.0.1", port), timeout=5.0) as s:
            s.sendall(b"GET /healthz HTTP/1.1\r\nHost: x\r\n\r\nGET /apps/index.json HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")
            st1, _, bd1, rest = recv_http(s)
            assert st1 == "HTTP/1.1 200 OK" and bd1 == b"ok\n"
            # rest may contain part or all of response 2
            while b"\r\n\r\n" not in rest:
                rest += s.recv(65536)
            h2, b2 = rest.split(b"\r\n\r\n", 1)
            assert h2.startswith(b"HTTP/1.1 200 OK\r\n")
            cl2 = int(re.search(rb"Content-Length: (\d+)", h2).group(1))
            while len(b2) < cl2:
                b2 += s.recv(65536)
            assert b2[:cl2] == files["apps/index.json"]; checks += 1

        with socket.create_connection(("127.0.0.1", port), timeout=5.0) as s:
            for ch in b"GET /healthz HTTP/1.0\r\n\r\n":
                s.sendall(bytes([ch]))
            st, hd, bd, _ = recv_http(s)
            assert st == "HTTP/1.0 200 OK" or st == "HTTP/1.1 200 OK"
            assert bd == b"ok\n" and hd.get("connection") == "close"; checks += 1

        # 50-thread concurrent burst (1,000 keep-alive requests)
        def worker(_):
            with socket.create_connection(("127.0.0.1", port), timeout=5.0) as s:
                for i in range(20):
                    conn = "close" if i == 19 else "keep-alive"
                    s.sendall(f"GET /apps/index.json HTTP/1.1\r\nHost: x\r\nConnection: {conn}\r\n\r\n".encode())
                    st, _, bd, _ = recv_http(s)
                    assert st == "HTTP/1.1 200 OK" and bd == files["apps/index.json"]

        with concurrent.futures.ThreadPoolExecutor(max_workers=50) as ex:
            list(ex.map(worker, range(50)))
        checks += 1000

        # Sequential loopback latency & RSS measurement
        n_bench = 5000
        with socket.create_connection(("127.0.0.1", port), timeout=5.0) as s:
            t0 = time.monotonic_ns()
            for i in range(n_bench):
                conn = "close" if i == n_bench - 1 else "keep-alive"
                s.sendall(f"GET /healthz HTTP/1.1\r\nHost: x\r\nConnection: {conn}\r\n\r\n".encode())
                st, _, bd, _ = recv_http(s)
                assert st == "HTTP/1.1 200 OK" and bd == b"ok\n"
            dt_ns = time.monotonic_ns() - t0
        rss = "unknown"
        for line in Path(f"/proc/{proc.pid}/status").read_text().splitlines():
            if line.startswith("VmRSS:"):
                rss = line.split(":", 1)[1].strip()
        print(f"BENCH: {n_bench} live loopback /healthz reqs in {dt_ns/1e6:.1f} ms ({dt_ns/n_bench/1e3:.2f} us/req, {n_bench/(dt_ns/1e9):.0f} req/s), VmRSS={rss}")

        # Graceful SIGTERM drain
        os.kill(proc.pid, signal.SIGTERM)
        rc = proc.wait(timeout=5.0)
        assert rc == 0, f"SIGTERM exit={rc}, stderr={proc.stderr.read()!r}"
        print(f"PASS: checks={checks}, SIGTERM_drain_exit=0, VmRSS={rss}")
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--silexc", default="silexc")
    ap.add_argument("--prebuilt", help="Verify an existing publisher-pages-sx binary instead of rebuilding")
    ap.add_argument("--check-sha256", help="Assert exact SHA-256 of built binary")
    args = ap.parse_args()
    server_dir = Path(__file__).resolve().parent
    with tempfile.TemporaryDirectory(prefix="pp-sx-") as td:
        tmp = Path(td)
        elf = Path(args.prebuilt) if args.prebuilt else build_server(server_dir, args.silexc, tmp)
        sz = verify_binary_properties(elf)
        sha = hashlib.sha256(elf.read_bytes()).hexdigest()
        if args.check_sha256:
            assert sha == args.check_sha256, f"SHA-256 mismatch: {sha} != {args.check_sha256}"
        run_live_suite(elf, tmp)
        print(f"ELF_OK: bytes={sz} (<20480) sha256={sha}")


if __name__ == "__main__":
    main()
