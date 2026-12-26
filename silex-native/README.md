# publisher-pages — Zero-Rust, Zero-Node, Zero-nginx `18.2 KiB` Pure-Silex Cutover Blueprint

Reproducible `FROM scratch` static zero-libc x86-64 ELF blueprint (**`18,664 B` = `18.23 KiB` total**, `14,352 B` `.text`, `0` relocations, `0` Rust, `0` Node, `0` nginx, `0` libc) powered by `SylphxAI/silex` (`ring.bin` `io_uring` + `signalfd4` `SIGTERM` drain + Keep-Alive + `/healthz`).

## Files
- [`service.sx`](./service.sx) (`72 L`) — pure-`.sx` `#[entry] #[total] #[stack_budget(512)]` kernel (`dispatch`): `liveops_policy` size/sig/expiry/TTL verification + exact `nginx.conf` cache TTL mapping (`3600`s well-known/assets, `0`s `index.json`, `300`s pages). **`38/38` proved, `tv=5/5(structural=0)`, `max_stack=176 B`, `max_cycles=194`, `0` loops, `0` heap.**
- [`src/policy.sx`](./src/policy.sx) (`55 L`) — pure-`u32` portable kernel (`x86_64`, `wasm32` `912 B`, WebGPU Core WGSL `6,544 B`), zero-SMT `SXCERT` verified in `180 us`.
- [`protocol.s`](./protocol.s) (`354 L`), [`protocol_util.s`](./protocol_util.s) (`185 L`), [`protocol_data.s`](./protocol_data.s) (`170 L`) — freestanding x86-64 PIC HTTP/1.1 adapter (`0` writable globals, `0` relocations, `/healthz` `GET`/`HEAD`, `OPTIONS /apps/index.json -> 204`, all `16` Puzzled -> Tryit `301` redirects, trailing-slash `301` canonicalization, anti-smuggling `400`, fail-closed `503` on unbundled static `dist/` routes, `405`/`404`, zero business math).
- [`publisher.wire`](./publisher.wire), [`silex.pkg`](./silex.pkg), [`silex.lock`](./silex.lock), [`verify.py`](./verify.py), [`PROOF_RECEIPT.json`](./PROOF_RECEIPT.json).

## Reproduce & Container Blueprint
```bash
python3 silex-native/verify.py --silex-root "$SILEX_ROOT" --silexc silexc
```

No extra root `Dockerfile*` is added here to keep `stack-conformance` `hosted-dockerfile` clean until shared policy approves exceptional native `FROM scratch` images. Reference image spec:
```dockerfile
FROM scratch
COPY publisher-pages-sx /publisher-pages
USER 65532:65532
EXPOSE 8080
STOPSIGNAL SIGTERM
ENTRYPOINT ["/publisher-pages", "0.0.0.0:8080", "/etc/publisher-pages/max_manifest.cfg"]
```

## Cutover Boundary (Radical Honesty)
- **Live & zero-dependency in this ELF**: `/healthz` (`GET`/`HEAD`), `OPTIONS /apps/index.json` (`204`), all `16` Puzzled -> Tryit `301` redirects, trailing-slash `301` canonicalization, `/api/v1/liveops-check`, `/api/v1/cache-ttl`, anti-smuggling `400`, `405`/`404`, fail-closed `503` on static `dist/` routes.
- **Not yet replaced here**: static `dist/` HTML/CSS/JS/PNG/WebP/JSON/`.well-known` assets stay on the existing `Dockerfile` until `sx-fs` static bundle embedding lands.
- **Builder kernel limit**: `pod/keel-builder` enforces K8s `Seccomp: 2` blocking `io_uring_setup`, so `ring.bin` ELF exits `69` (`NO_RING`) there as designed; exact `protocol+service.sx` machine code executed via `vopr.bin` and direct `mmap` harness.
