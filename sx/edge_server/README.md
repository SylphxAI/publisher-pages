# publisher-pages pure-Silex edge server (`sx/edge_server`)

Source-only, zero-Rust, zero-libc, zero-assembly static Linux x86-64 ELF64 HTTP/1.1 edge server implementing `publisher-pages` routing, `puzzled` -> `tryit.fun` `301` redirects, security headers, CORS, and ETag/SWR semantics (no overlap with `server/`, `silex-native/`, or `sx/listing_validator/`).

- **Packaging**: `silex.pkg` links external `SylphxAI/silex/stdlib/sys/linux_syscall.sx` at build time (zero copied stdlib, zero `.s` assembly, zero committed binaries).
- **Routes**:
  - `GET`/`HEAD` `/healthz`, `/readyz`: `200 ok\n` (`503` while draining).
  - `GET /metrics`: `404` on public port; `200` counters on loopback `INTERNAL_PORT` only.
  - `GET`/`HEAD` `/apps/puzzled*` & `/apps/zh-hant/puzzled*` (8 routes + optional trailing `/`): `301` to `https://tryit.fun/...`.
  - `GET`/`HEAD` `/apps/index.json`: `application/json`, `Cache-Control: public, max-age=300, stale-while-revalidate=60, no-transform`, CORS `*`, weak/strong/list/`*` `If-None-Match` -> `304 Not Modified` (empty `[]` while no static bundle is mounted).
  - `GET`/`HEAD` `/apps*`, `/.well-known/apple-app-site-association`, `/.well-known/assetlinks.json`: `503` fail-closed while static bundle mounting is pending.
  - `OPTIONS`: `204` CORS preflight; other methods -> `405` (`Allow: GET, HEAD, OPTIONS`).
- **Build note**: uses `&[u8]` slices; all `.sx` files pass `silexc cas-hash` under Stage-3 CI.

## Verify
```sh
python3 sx/edge_server/verify_publisher_pages_edge.py --silexc /path/to/stage2.elf --linux-syscall /path/to/linux_syscall.sx --bench-n 2000
```
