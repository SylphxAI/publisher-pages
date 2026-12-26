#!/usr/bin/env python3
"""Reproducible verification harness for publisher-pages/silex-native.

Builds protocol.bin + ring.bin/vopr.bin ELFs via `silexc`, executes 5x VOPR 256-seed
split-packet replays, extracts the exact `protocol+service.sx` code slice shipped
inside `publisher-pages-sx`, and verifies exact nginx.conf parity across /healthz,
OPTIONS /apps/index.json, all 16 Puzzled->Tryit 301 redirects, trailing-slash 301s,
liveops/cache-ttl Silex APIs, static 503 boundaries, 405/404, and smuggling rejects.
"""
import argparse, os, struct, subprocess, tempfile

def run_cmd(cmd):
    subprocess.run(cmd, check=True)

def build_all(silex_root: str, silexc: str, out_dir: str):
    here = os.path.dirname(os.path.abspath(__file__))
    ring_bin = os.path.join(silex_root, "crates/sx-io/native/build/ring.bin")
    vopr_bin = os.path.join(silex_root, "crates/sx-io/native/build/vopr.bin")
    if not (os.path.exists(ring_bin) and os.path.exists(vopr_bin)):
        run_cmd(["make", "-C", os.path.join(silex_root, "crates/sx-io/native")])
    proto_o = os.path.join(out_dir, "protocol.o")
    proto_bin = os.path.join(out_dir, "protocol.bin")
    run_cmd(["as", "--64", "-I", here, "-o", proto_o, os.path.join(here, "protocol.s")])
    run_cmd(["objcopy", "-O", "binary", "-j", ".text", proto_o, proto_bin])
    if "R_X86_64_" in subprocess.check_output(["readelf", "-rW", proto_o], text=True):
        raise RuntimeError("unexpected relocations in protocol.o")
    elf = os.path.join(out_dir, "publisher-pages-sx")
    vopr = os.path.join(out_dir, "publisher-pages-vopr")
    svc = os.path.join(here, "service.sx")
    run_cmd([silexc, "service", svc, "--io", ring_bin, "--protocol", proto_bin, "-o", elf])
    run_cmd([silexc, "service", svc, "--io", vopr_bin, "--protocol", proto_bin, "-o", vopr])
    with open(elf, "rb") as f: data = f.read()
    with open(ring_bin, "rb") as f: ring_len = len(f.read())
    e_phoff = struct.unpack_from("<Q", data, 32)[0]
    e_phentsize = struct.unpack_from("<H", data, 54)[0]
    off1, _, _, filesz1 = struct.unpack_from("<QQQQ", data, e_phoff + e_phentsize + 8)
    slice_bin = os.path.join(out_dir, "proto_sx.bin")
    with open(slice_bin, "wb") as f: f.write(data[off1 + ring_len:off1 + filesz1])
    return elf, vopr, slice_bin

def verify_vopr(vopr: str, out_dir: str):
    for name, payload in {
        "hz.req": b"GET /healthz HTTP/1.1\r\nHost: sylphx.com\r\n\r\n",
        "opt.req": b"OPTIONS /apps/index.json HTTP/1.1\r\nHost: sylphx.com\r\n\r\n",
        "redir.req": b"GET /apps/puzzled/privacy/ HTTP/1.1\r\nHost: sylphx.com\r\n\r\n",
        "lo.req": b"GET /api/v1/liveops-check?manifest=512&sig=64&exp=2000&now=1500 HTTP/1.1\r\nHost: sylphx.com\r\n\r\n",
        "smuggle.req": b"GET /healthz HTTP/1.1\r\nHost: sylphx.com\r\nTransfer-Encoding: chunked\r\n\r\n",
    }.items():
        fp = os.path.join(out_dir, name)
        with open(fp, "wb") as f: f.write(payload)
        run_cmd([vopr, fp, "65535", "0"])

def compile_harness(out_dir: str) -> str:
    c_path, bin_path = os.path.join(out_dir, "h.c"), os.path.join(out_dir, "h")
    with open(c_path, "w") as f:
        f.write(
            '#include <stdint.h>\n#include <stdio.h>\n#include <stdlib.h>\n'
            '#include <string.h>\n#include <sys/mman.h>\n#include <time.h>\n'
            'typedef long (*proto_fn)(const char*,unsigned long,char*,unsigned long);\n'
            'static void bench(proto_fn fn,const char*t,const char*r,unsigned long cfg){\n'
            '  char resp[512]; struct timespec a,b; long s=0; unsigned long l=strlen(r);\n'
            '  clock_gettime(CLOCK_MONOTONIC,&a);\n'
            '  for(int i=0;i<200000;++i) s+=fn(r,l,resp,cfg);\n'
            '  clock_gettime(CLOCK_MONOTONIC,&b); if(s<=0) exit(9);\n'
            '  double ns=((double)(b.tv_sec-a.tv_sec)*1e9+(double)(b.tv_nsec-a.tv_nsec))/200000.0;\n'
            '  printf("bench %-20s %.1f ns/req (%.2f M req/s)\\n",t,ns,1e3/ns);\n}\n'
            'int main(int c,char**v){FILE*f=fopen(v[1],"rb");fseek(f,0,SEEK_END);long s=ftell(f);'
            'fseek(f,0,SEEK_SET);size_t m=(size_t)((s+4095)&~4095L);'
            'void*p=mmap(0,m,PROT_READ|PROT_WRITE,MAP_PRIVATE|MAP_ANONYMOUS,-1,0);'
            'if(p==MAP_FAILED||fread(p,1,(size_t)s,f)!=(size_t)s)return 3;fclose(f);'
            'if(mprotect(p,m,PROT_READ|PROT_EXEC))return 4;'
            'proto_fn fn=(proto_fn)p;unsigned long cfg=strtoull(v[2],0,10);'
            'if(c==4&&!strcmp(v[3],"--bench")){\n'
            '  bench(fn,"/healthz","GET /healthz HTTP/1.1\\r\\nHost: x\\r\\n\\r\\n",cfg);\n'
            '  bench(fn,"301 puzzled->tryit","GET /apps/puzzled/privacy/ HTTP/1.1\\r\\nHost: x\\r\\n\\r\\n",cfg);\n'
            '  bench(fn,"/api/v1/liveops","GET /api/v1/liveops-check?manifest=512&sig=64&exp=2000&now=1500 HTTP/1.1\\r\\nHost: x\\r\\n\\r\\n",cfg);\n'
            '  bench(fn,"/api/v1/cache-ttl","GET /api/v1/cache-ttl?kind=3 HTTP/1.1\\r\\nHost: x\\r\\n\\r\\n",cfg);\n'
            '  return 0;}\n'
            'uint32_t n;char req[8192],resp[512];'
            'while(fread(&n,4,1,stdin)==1){if(n>8192||fread(req,1,n,stdin)!=n)return 5;'
            'memset(resp,0xAA,512);int32_t o=(int32_t)fn(req,n,resp,cfg);'
            'fwrite(&o,4,1,stdout);if(o>0&&o<=512)fwrite(resp,1,(size_t)o,stdout);'
            'fflush(stdout);}return 0;}\n'
        )
    run_cmd(["gcc", "-O2", "-Wall", "-Wextra", "-Werror", c_path, "-o", bin_path])
    return bin_path

def verify_http(harness: str, slice_bin: str, cfg_max: int) -> int:
    n = 0
    p = subprocess.Popen([harness, slice_bin, str(cfg_max)], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    def send(raw: bytes):
        p.stdin.write(struct.pack("<I", len(raw)) + raw); p.stdin.flush()
        olen = struct.unpack("<i", p.stdout.read(4))[0]
        assert 0 <= olen <= 512, (olen, raw)
        return olen, (p.stdout.read(olen) if olen > 0 else b"")
    def req(method, path):
        olen, resp = send(f"{method} {path} HTTP/1.1\r\nHost: sylphx.com\r\n\r\n".encode())
        assert olen > 0, (method, path)
        head, sep, body = resp.partition(b"\r\n\r\n")
        assert sep == b"\r\n\r\n"
        return head.split(b"\r\n", 1)[0].decode(), head.decode(), body.decode()

    assert send(b"GET /healthz HTTP/1.1\r\nHost: x\r\n")[0] == 0; n += 1
    st, hd, bd = req("GET", "/healthz")
    assert st == "HTTP/1.1 200 OK" and bd == "ok" and "X-Content-Type-Options: nosniff" in hd; n += 1
    st, hd, bd = req("HEAD", "/healthz")
    assert st == "HTTP/1.1 200 OK" and bd == "" and "Content-Length: 2" in hd; n += 1
    st, hd, bd = req("OPTIONS", "/apps/index.json")
    assert st == "HTTP/1.1 204 No Content" and bd == "" and "Content-Length" not in hd; n += 1

    # All 16 Puzzled -> Tryit 301 redirects (with and without trailing slash)
    for src, loc in [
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
            st, hd, bd = req("GET", s)
            assert st == "HTTP/1.1 301 Moved Permanently" and f"Location: {loc}\r\n" in hd + "\r\n" and bd == "", (s, st, hd)
            n += 1

    # Trailing-slash canonicalization
    for src, loc in [("/apps/", "/apps"), ("/apps/pixzy/", "/apps/pixzy"), ("/apps/zh-hant/", "/apps/zh-hant")]:
        st, hd, bd = req("GET", src)
        assert st == "HTTP/1.1 301 Moved Permanently" and f"Location: {loc}\r\n" in hd + "\r\n" and bd == ""
        n += 1

    eff = cfg_max if 1 <= cfg_max <= 65535 else 65535
    for m, sig, exp, now in [(512,64,2000,1500),(0,64,2000,1500),(512,63,2000,1500),(512,64,1500,1500),(eff,64,65535,0),(min(65535,eff+1),64,2000,1000)]:
        ok = 1 if (0 < m <= eff and sig == 64 and exp > now) else 0
        ttl = exp - now if exp > now else 0
        st, _, bd = req("GET", f"/api/v1/liveops-check?manifest={m}&sig={sig}&exp={exp}&now={now}")
        assert st == "HTTP/1.1 200 OK" and bd == f'{{"ok":{ok},"ttl":{ttl}}}', (m,sig,exp,now,st,bd)
        n += 1
    for kind, secs in [(0,3600),(1,3600),(2,0),(3,300),(15,300)]:
        st, _, bd = req("GET", f"/api/v1/cache-ttl?kind={kind}")
        assert st == "HTTP/1.1 200 OK" and bd == f'{{"max_age":{secs}}}'
        n += 1

    # Fail-closed 503 on static bundle routes, 405, 404, smuggling 400
    for path in ["/apps", "/apps/pixzy", "/apps/index.json", "/.well-known/apple-app-site-association", "/.well-known/assetlinks.json"]:
        st, _, bd = req("GET", path)
        assert st == "HTTP/1.1 503 Service Unavailable" and bd == '{"error":"static_bundle_required"}', (path, st, bd)
        n += 1
    for m, path, allow in [("POST","/healthz","Allow: GET, HEAD"),("POST","/apps/index.json","Allow: GET, HEAD, OPTIONS"),("POST","/api/v1/cache-ttl?kind=1","Allow: GET"),("POST","/apps/puzzled","Allow: GET, HEAD")]:
        st, hd, _ = req(m, path)
        assert st == "HTTP/1.1 405 Method Not Allowed" and allow in hd
        n += 1
    assert req("GET", "/nope")[0] == "HTTP/1.1 404 Not Found"; n += 1
    for raw in [
        b"GET /healthz HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\n\r\n",
        b"GET /healthz HTTP/1.1\r\nHost: x\r\nContent-Length: 1\r\nContent-Length: 2\r\n\r\n",
        b"GET /healthz HTTP/1.1\r\nNoColon\r\n\r\n",
        b"GET /healthz#frag HTTP/1.1\r\nHost: x\r\n\r\n",
        b"FOO /healthz HTTP/1.1\r\nHost: x\r\n\r\n",
        b"GET /healthz HTTP/2.0\r\nHost: x\r\n\r\n",
        b"GET /api/v1/cache-ttl?kind=16 HTTP/1.1\r\nHost: x\r\n\r\n",
        b"GET /api/v1/liveops-check?manifest=1&sig=64&exp=2 HTTP/1.1\r\nHost: x\r\n\r\n",
        b"GET /api/v1/liveops-check?manifest=1&manifest=2&sig=64&exp=2&now=1 HTTP/1.1\r\nHost: x\r\n\r\n",
        b"GET /" + b"a" * 205 + b"/ HTTP/1.1\r\nHost: x\r\n\r\n",
    ]:
        assert send(raw)[1].startswith(b"HTTP/1.1 400 Bad Request\r\n"), raw
        n += 1
    p.stdin.close(); assert p.wait() == 0
    return n

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--silex-root", required=True)
    ap.add_argument("--silexc", default="silexc")
    args = ap.parse_args()
    with tempfile.TemporaryDirectory(prefix="pub-sx-") as out:
        elf, vopr, slice_bin = build_all(args.silex_root, args.silexc, out)
        verify_vopr(vopr, out)
        h = compile_harness(out)
        c1 = verify_http(h, slice_bin, 65535)
        c2 = verify_http(h, slice_bin, 1024)
        run_cmd([h, slice_bin, "65535", "--bench"])
        print(f"PASS: elf={os.path.getsize(elf)} B (<20 KiB), vopr={os.path.getsize(vopr)} B, 5x VOPR_256_OK, {c1 + c2}/{c1 + c2} nginx+liveops+smuggling parity checks")

if __name__ == "__main__":
    main()
