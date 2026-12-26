#!/usr/bin/env python3
"""Prove and deterministically compile src/silex/liveops_policy.sx via Stage-3 silexc."""
import argparse
import hashlib
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

EXPECTED_EXPORTS = (
    "liveops_manifest_size_ok",
    "liveops_sig_len_ok",
    "liveops_not_expired",
    "liveops_notice_len_ok",
    "liveops_notice_count_ok",
    "liveops_ttl_remaining",
)


def read_uleb(buf: bytes, i: int) -> tuple[int, int]:
    val = shift = 0
    while True:
        b = buf[i]
        i += 1
        val |= (b & 0x7F) << shift
        if not (b & 0x80):
            return val, i
        shift += 7


def inspect_wasm(data: bytes) -> tuple[int, tuple[str, ...]]:
    assert data[:8] == b"\x00asm\x01\x00\x00\x00", "invalid wasm header"
    imports = 0
    exports: list[str] = []
    i = 8
    while i < len(data):
        sid = data[i]
        i += 1
        sz, i = read_uleb(data, i)
        end = i + sz
        if sid == 2:
            imports, _ = read_uleb(data, i)
        elif sid == 7:
            cnt, j = read_uleb(data, i)
            for _ in range(cnt):
                nlen, j = read_uleb(data, j)
                name = data[j : j + nlen].decode("utf-8")
                j += nlen
                kind = data[j]
                j += 1
                _, j = read_uleb(data, j)
                if kind == 0:
                    exports.append(name)
        i = end
    return imports, tuple(exports)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--silexc", default=os.environ.get("SILEXC", "").strip() or shutil.which("silexc") or "")
    args = ap.parse_args()
    if not args.silexc:
        raise SystemExit("silexc is required (pass --silexc or set SILEXC)")
    here = Path(__file__).resolve().parent
    sx = here / "liveops_policy.sx"
    lock_digest = (here / "liveops_policy.lock").read_text("utf-8").split()[0]
    got_digest = hashlib.sha256(sx.read_bytes()).hexdigest()
    assert got_digest == lock_digest, f"liveops_policy.sx drift: {got_digest} != {lock_digest}"
    prove = subprocess.run([args.silexc, "prove", str(sx)], text=True, capture_output=True, check=True)
    with tempfile.TemporaryDirectory(prefix="pp-liveops-") as td:
        a, b = Path(td) / "a.wasm", Path(td) / "b.wasm"
        subprocess.run([args.silexc, "--emit=wasm", str(sx), "-o", str(a)], check=True)
        subprocess.run([args.silexc, "--emit=wasm", str(sx), "-o", str(b)], check=True)
        ba, bb = a.read_bytes(), b.read_bytes()
    assert ba == bb, "non-deterministic wasm output"
    imports, exports = inspect_wasm(ba)
    assert imports == 0 and exports == EXPECTED_EXPORTS, (imports, exports)
    assert len(ba) < 1024, f"wasm too large: {len(ba)}"
    print(f"LIVEOPS_POLICY_OK: prove={prove.stdout.strip()} bytes={len(ba)} imports=0 exports={len(exports)} det=1 sha256={hashlib.sha256(ba).hexdigest()}")


if __name__ == "__main__":
    main()
