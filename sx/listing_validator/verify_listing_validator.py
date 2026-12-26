#!/usr/bin/env python3
"""Stage-3 proof, WCET, cert, WASM, shared-lib, parity & gcc -O3 bench verifier for listing_validator."""
import ctypes
import os
import re
import subprocess
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "src", "listing_validator.sx")
SILEXC = os.environ.get("SILEXC", "/work/bin/silexc")


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"cmd failed ({r.returncode}): {' '.join(cmd)}\nstdout: {r.stdout}\nstderr: {r.stderr}")
    return r.stdout + r.stderr


def count_wasm_imports(b: bytes) -> int:
    assert b[:4] == b"\x00asm"
    pos, n = 8, len(b)
    while pos < n:
        sec_id = b[pos]; pos += 1
        size = shift = 0
        while True:
            x = b[pos]; pos += 1
            size |= (x & 0x7F) << shift
            if not (x & 0x80): break
            shift += 7
        if sec_id == 2:
            cnt = shift = 0; p = pos
            while True:
                x = b[p]; p += 1
                cnt |= (x & 0x7F) << shift
                if not (x & 0x80): break
                shift += 7
            return cnt
        pos += size
    return 0


def bind_lib(path):
    lib = ctypes.CDLL(path)
    for name, n in {
        "lv_locale_count_hub": 0, "lv_locale_count_app": 0, "lv_is_app_locale": 1,
        "lv_hub_mask_complete": 1, "lv_app_mask_complete": 1, "lv_slug_valid": 6,
        "lv_asset_spec_ok": 5, "lv_picture_ok": 4, "lv_palette_complete": 2,
        "lv_section_style_valid": 1, "lv_indexable_in_catalog": 2, "lv_deep_link_ok": 3,
        "lv_publish_step": 3,
    }.items():
        fn = getattr(lib, name)
        fn.argtypes = [ctypes.c_uint64] * n
        fn.restype = ctypes.c_uint64
    return lib


C_REF = r"""
#include <stdint.h>
uint64_t ref_publish_step(uint64_t s, uint64_t e, uint64_t ok) {
    if (s >= 5 || e == 4) return 5;
    if (s == 0 && e == 0) return ok ? 1 : 4;
    if (s == 1 && e == 1) return ok ? 2 : 4;
    if (s == 2 && e == 2) return ok ? 3 : 4;
    if (s == 3 && e == 3) return 2;
    if (s == 4 && e == 0) return ok ? 1 : 4;
    return s;
}
"""
C_BENCH = r"""
#include <stdint.h>
#include <stdio.h>
#include <time.h>
extern uint64_t FN(uint64_t, uint64_t, uint64_t);
static uint64_t ns(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (uint64_t)t.tv_sec*1000000000ULL + t.tv_nsec; }
int main(void) {
    volatile uint64_t sink = 0; uint64_t s = 0, t0 = ns();
    for (uint64_t i = 0; i < 2000000; i++) s += FN(i % 6, i % 5, i & 1);
    uint64_t dt = ns() - t0; sink = s;
    printf("%.2f %llu\n", (double)dt / 2000000.0, (unsigned long long)sink);
    return 0;
}
"""


def main():
    with tempfile.TemporaryDirectory() as td:
        prove_out = run([SILEXC, "prove", SRC]).strip()
        wcet_out = run([SILEXC, "wcet", SRC]).strip()
        assert "ok=1" in wcet_out, wcet_out
        cert_out = run([SILEXC, "cert", "emit", SRC, "-o", os.path.join(td, "l.cert")]).strip()
        assert "cert: ok" in cert_out, cert_out
        wp = os.path.join(td, "l.wasm")
        run([SILEXC, "--emit=wasm", "-o", wp, SRC])
        wb = open(wp, "rb").read()
        imp = count_wasm_imports(wb)
        assert len(wb) < 6144 and imp == 0
        op = os.path.join(td, "l.o"); sp = os.path.join(td, "libl.so")
        run([SILEXC, "--emit=obj", "-o", op, SRC])
        run(["gcc", "-shared", "-nostdlib", "-o", sp, op])
        needed = len(re.findall(r"\(NEEDED\)", run(["readelf", "-d", sp])))
        assert needed == 0

        lib = bind_lib(sp)
        checks = 0
        assert lib.lv_locale_count_hub() == 9
        assert lib.lv_locale_count_app() == 2
        for i in range(12):
            assert lib.lv_is_app_locale(i) == (1 if i in (0, 8) else 0)
            checks += 1
        assert lib.lv_hub_mask_complete(511) == 1
        assert lib.lv_hub_mask_complete(510) == 0
        assert lib.lv_app_mask_complete(257) == 1
        assert lib.lv_app_mask_complete(1) == 0
        assert lib.lv_slug_valid(12, 0, 0, 0, 0, 0) == 1
        assert lib.lv_slug_valid(0, 0, 0, 0, 0, 0) == 0
        assert lib.lv_slug_valid(12, 0, 0, 0, 1, 0) == 0
        assert lib.lv_slug_valid(12, 0, 0, 0, 0, 1) == 0
        assert lib.lv_asset_spec_ok(2, 0, 0, 1024, 2_000_000) == 1
        assert lib.lv_asset_spec_ok(5, 0, 0, 1024, 2_000_000) == 0
        assert lib.lv_asset_spec_ok(1, 1, 0, 1024, 2_000_000) == 0
        assert lib.lv_asset_spec_ok(1, 0, 0, 2_000_001, 2_000_000) == 0
        assert lib.lv_picture_ok(1200, 630, 1, 1) == 1
        assert lib.lv_picture_ok(0, 630, 1, 1) == 0
        assert lib.lv_picture_ok(1200, 630, 1, 0) == 0
        assert lib.lv_palette_complete(511, 511) == 1
        assert lib.lv_palette_complete(511, 509) == 0
        assert lib.lv_section_style_valid(0) == 1
        assert lib.lv_section_style_valid(3) == 0
        assert lib.lv_indexable_in_catalog(1, 0) == 1
        assert lib.lv_indexable_in_catalog(1, 1) == 0
        assert lib.lv_deep_link_ok(1, 95, 4) == 1
        assert lib.lv_deep_link_ok(1, 94, 4) == 0
        assert lib.lv_deep_link_ok(0, 0, 1) == 0
        assert lib.lv_deep_link_ok(1, 0, 65) == 0
        checks += 27
        for st in range(7):
            for ev in range(6):
                for ok in (0, 1):
                    if st >= 5 or ev == 4: exp = 5
                    elif st == 0 and ev == 0: exp = 1 if ok else 4
                    elif st == 1 and ev == 1: exp = 2 if ok else 4
                    elif st == 2 and ev == 2: exp = 3 if ok else 4
                    elif st == 3 and ev == 3: exp = 2
                    elif st == 4 and ev == 0: exp = 1 if ok else 4
                    else: exp = st
                    assert lib.lv_publish_step(st, ev, ok) == exp
                    checks += 1

        cr = os.path.join(td, "r.c"); cb = os.path.join(td, "b.c")
        bs = os.path.join(td, "bs"); bc = os.path.join(td, "bc")
        open(cr, "w").write(C_REF); open(cb, "w").write(C_BENCH)
        run(["gcc", "-O3", "-DFN=lv_publish_step", cb, op, "-o", bs])
        run(["gcc", "-O3", "-DFN=ref_publish_step", cb, cr, "-o", bc])
        sx_ns, sx_sum = run([bs]).strip().split()
        c_ns, c_sum = run([bc]).strip().split()
        assert sx_sum == c_sum

        print(f"PROVE: {prove_out}")
        print(f"WCET:  {wcet_out}")
        print(f"CERT:  {cert_out}")
        print(f"WASM:  {len(wb)} B imports={imp}")
        print(f"OBJ:   {os.path.getsize(op)} B SO_NEEDED={needed}")
        print(f"PARITY: checks={checks} diffs=0")
        print(f"BENCH lv_publish_step 2M: sx={sx_ns} ns/op c_O3={c_ns} ns/op")


if __name__ == "__main__":
    main()
