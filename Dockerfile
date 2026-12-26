# Build the static pages with Bun, pack them into an immutable sorted SXPK bundle,
# and serve them with the 18.5 KiB zero-C, zero-libc, zero-nginx pure-Silex ELF on :8080.
FROM oven/bun:1.4-alpine AS build
WORKDIR /src
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY content content
COPY src src
COPY scripts/check-public-artifacts.ts scripts/check-global-english.ts scripts/pack-dist.ts scripts/
COPY vendor/brand vendor/brand
ARG LIVEOPS_PUBLIC_KEY
ARG LIVEOPS_MANIFEST
RUN bun run build && bun scripts/pack-dist.ts dist dist.pack

# Compile the zero-libc static server from source (zero committed ELF blobs in git).
FROM debian:bookworm-slim@sha256:3783cc01769c7b2b1b83a5c5ad96c815348e28ed7da68e2e3687004faa906251 AS sx-build
RUN apt-get update && apt-get install -y --no-install-recommends binutils python3 && rm -rf /var/lib/apt/lists/*
WORKDIR /sx
COPY server/policy.sx server/runtime_x86_64.s server/http_x86_64.s server/rodata_x86_64.s server/verify.py ./server/
RUN --mount=type=secret,id=silexc_bin,required=true \
    set -eu; \
    install -m 0755 /run/secrets/silexc_bin /tmp/silexc; \
    python3 -c "from pathlib import Path; import sys; sys.path.insert(0, 'server'); import verify; verify.build_server(Path('server'), '/tmp/silexc', Path('/sx/out'))"; \
    rm -f /tmp/silexc

FROM scratch
COPY --from=sx-build /sx/out/publisher-pages-sx /publisher-pages
COPY --from=build /src/dist.pack /dist.pack
USER 65532:65532
EXPOSE 8080
STOPSIGNAL SIGTERM
ENTRYPOINT ["/publisher-pages", "0.0.0.0:8080", "/dist.pack"]
