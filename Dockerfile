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

FROM scratch
COPY server/publisher-pages-sx /publisher-pages
COPY --from=build /src/dist.pack /dist.pack
USER 65532:65532
EXPOSE 8080
STOPSIGNAL SIGTERM
ENTRYPOINT ["/publisher-pages", "0.0.0.0:8080", "/dist.pack"]
