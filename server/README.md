# Pure-Silex `FROM scratch` Static Server (`publisher-pages-sx`)

Zero-nginx, zero-Rust, zero-Node, zero-C, zero-libc static x86-64 Linux ELF64 server (**`14,832 B` = `14.48 KiB`**, `0` dynamic sections, `0` relocations, `0` writable `.data`/`.bss`/`.got`/`.plt` sections) serving an immutable, sorted, read-only `mmap`'d `SXPK` bundle packed from `dist/` at Docker build time (`scripts/pack-dist.ts`).

## Architecture
- `policy.sx`: proved pure-`.sx` HTTP policy kernel (`#[export_c] #[total]`): Cache-Control SWR gating, CSP `script-src`, CORS gating, `SXPK` overflow-safe bounds checks, method gate, Keep-Alive policy, `SIGTERM` drain predicate, URI length/open-redirect guard, and LiveOps invariants. **`44/44` proved, `tv=11/11(structural=0)`, zero-SMT `SXCERT` verified (`max_stack=16 B`).**
- `runtime_x86_64.s`: freestanding Linux syscall runtime (`openat`/`statx`/`mmap`, `signalfd4` `SIGTERM`/`SIGINT` drain, `SIGPIPE=IGN`, `epoll`, partial `recvfrom`/`sendmsg(MSG_NOSIGNAL, iov[2])`, `512` connection slots in anonymous `mmap`, 10s idle sweep).
- `http_x86_64.s`: strict HTTP/1.1 parser, anti-smuggling `400` gate, weak/strong/list/`*` `If-None-Match` (`304`), `O(log N)` binary search over `SXPK`, 16 Puzzled -> Tryit `301` redirects, relative trailing-slash `301`, `404` HTML fallback, `405` `Allow`.
- `rodata_x86_64.s`: read-only header, CSP, `Cache-Control`, CORS, `Content-Type` (ids `0..15`), and Puzzled redirect tables.
- `publisher-pages-sx`: deterministic stripped static ELF64 built with `silexc-v6` (`sha256: 355fbe0959e5f92c7281f489d9f251d547af4a50ccf9a7af60e3f9fda63cca0d`).

## Reproduce & Verify
Rebuild from source with `silexc` and run the live TCP parity suite (`1,116` checks, 50-thread burst, `SXPK` tamper rejection, `SIGTERM` graceful drain, latency & RSS measurement):
```sh
python3 server/verify.py --silexc /path/to/silexc --check-sha256 355fbe0959e5f92c7281f489d9f251d547af4a50ccf9a7af60e3f9fda63cca0d
```

Verify the committed binary without `silexc`:
```sh
python3 server/verify.py --prebuilt server/publisher-pages-sx --check-sha256 355fbe0959e5f92c7281f489d9f251d547af4a50ccf9a7af60e3f9fda63cca0d
```

## Runtime Notes
- Uses `epoll` (compatible with bare-metal Linux, `sylphx-cell`, Docker default seccomp, and K8s `RuntimeDefault` seccomp without crashing on blocked `io_uring_setup`).
- Runs as non-root `USER 65532:65532` with zero filesystem writes at runtime; never opens user-supplied paths after startup (`SXPK` lookup only).
- Measured loopback RSS on `AMD EPYC 9454P`: `2,596 kB` (`~2.5 MiB`).
