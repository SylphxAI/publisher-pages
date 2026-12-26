![publisher-pages](https://mark.sylphx.com/api/v1/mark/hero.svg?type=minimal&color=0%3A1f5e4b%2C50%3Ae8f0ec%2C100%3Afbfaf7&text=publisher-pages&desc=The%20Sylphx%20publisher%20pages%20on%20sylphx.com)

# publisher-pages

The Sylphx publisher pages on `sylphx.com`: the app directory,
one landing, privacy, terms and support page per app, and
the universal-link and app-link files.

- Vision: [docs/vision.md](docs/vision.md)
- Capabilities and completion oracles: [docs/capabilities.md](docs/capabilities.md)
- Discovery loop and measurement boundaries: [docs/growth.md](docs/growth.md)
- Product sites, one project and one site per product: [docs/product-sites.md](docs/product-sites.md)

The tools under “Open-source tools” are separate JSON files in
`content/tools/`. Each contains a name, an HTTPS URL and a summary in
each catalog language. The hub reads the files in filename order;
adding a tool does not require editing a list.

## What it serves

| Path on sylphx.com | Page |
|---|---|
| `/apps` | Browsable directory of eligible Sylphx apps and open-source tools |
| `/apps/{locale}` | Localized catalog: `de`, `es`, `fr`, `ja`, `ko`, `pt-br`, `zh-hans`, `zh-hant`; `/apps` is English and x-default |
| `/apps/index.json` | The apps that run on Sylphx as `[{slug, name, url, summary, services}]`, ETag, fresh 300 seconds plus up to 60 seconds stale while revalidating; public, credential-free browser reads |
| `/apps/{app}` | App landing page |
| `/apps/{app}/privacy`, `/apps/{app}/terms`, `/apps/{app}/support` | Privacy policy, terms of use and support page |
| `/apps/zh-hant/…` | Standalone landing, privacy, terms and support in Traditional Chinese |
| `/apps/puzzled`, `/apps/puzzled/{privacy,terms,support}` and their `zh-hant` twins | 301 to the same page on `tryit.fun`: Puzzled is now Tryit, on its own site |
| `/.well-known/apple-app-site-association`, `/.well-known/assetlinks.json` | Universal Links and Android App Links for the app paths |

The site is a separate Sylphx Hosting project mounted at exactly three paths of
`sylphx.com`: `/apps`, `/.well-known/apple-app-site-association`
and `/.well-known/assetlinks.json`. The mount is the service's `path_prefixes`
and the `[[domains]] hostname = "sylphx.com"` entry in [sylphx.toml](sylphx.toml):
`sylphx.com` stays the platform site's host and the platform routes only these
paths here, because the project is platform-owned and declares explicit
prefixes beside that host's catch-all. Everything else on the host, including
`/open-source`, `/zh-hant` and the rest of `/.well-known`, belongs to the
platform site. Product text lives here, not in the shared platform. All page
URLs stay inside the mounted paths: language twins sit under each prefix and
the stylesheet is at `/apps/_assets/site.css`. Locale segments and `_assets` are reserved as app slugs.

## The hub

An app is listed on `/apps` and in `/apps/index.json` when its JSON has
`services` and is not marked `coming-soon`. The services it runs on are proven by the `sylphx.toml` in its
repository and a public URL that answers 200. Services stay in the machine catalog, not on the card. The directory uses the app’s localized category, public platforms and outcome (`tagline`). An app with its own site sets `external` and gets a card that points there.

An app whose landing is on this site but whose `sylphx.toml` declares no
service yet (Number Grove) gets a card after those, tagged with its
`availability` ("Coming soon"). It stays out of
`/apps/index.json`, which sylphx.com's home page shows as products running on
the platform. An external app without `services` is not listed.
Standalone sites also read this same catalog for “More by Sylphx”; use a
credential-free GET and omit the current app by `slug`.

Only list products published by Sylphx Limited. Exclude other group entities,
third-party and client-owned products, and staging sites from the catalog.

## Adding or changing an app

Each app owns its content as one JSON file, `publisher/app.json` in the app's
own repository, in the format of [content/apps/number-grove.json](content/apps/number-grove.json)
and the `AppContent` type in [src/content.ts](src/content.ts). Submit updates to
`content/apps/{slug}.json` by pull request. Keep repository provenance out of
the public payload; Git history records the change.

- Categories and summaries have all nine catalog languages. Use the official local `icon` and set `catalog` with a filter group and verified public access modes. A demo or web studio is not proof of an installable app. Names use the English brand
  name unless an edition supplies a localized one. App landing, support and policy prose
  have separate full English and Traditional Chinese editions. The build rejects missing translations.
- An app with its own website sets `external` to that URL: it gets a card on
  `/apps` that links out. Set `externalLocales` for verified alternate destinations on the same
  product site. The catalog labels English handoffs when no localized destination is available.
  If the app also needs bilingual publisher pages, set
  `publisherPages` with the product’s official privacy and terms URLs in each
  locale. The publisher privacy page links to the full product policy, and the
  publisher terms page sends readers to the product terms rather than copying them.
- `deepLinks.apple.appIds` (`TEAMID.bundle.id`) and `deepLinks.android`
  (package name and signing-certificate SHA-256 fingerprints) generate the
  app-link files. Apple paths default to `/apps/{slug}/*`.
- Optional, for a fuller landing page: `theme` (the app's own colours for
  light and dark, as `#rrggbb` for the shared sheet's custom properties,
  served as `/apps/_assets/{slug}/theme.css`),
  `icon`, `hero` and `screenshots` (image files kept in
  `content/apps/{slug}/`, one per language, served from
  `/apps/_assets/{slug}/`), `sections` (`steps`, `cards` or `list`),
  `featuresHeading` and `plans`. A page with `sections` uses the wide layout
  and shows the support FAQ. The build fails on a missing image file.
- `icon` and `theme` come from the app's brand home, the `brand/` folder in
  its own repository. The icon is a byte-for-byte copy of its app-icon master,
  and the theme colours are values from its `brand/tokens.json`. Never redraw
  an icon or pick a colour here. Number Grove's `icon.svg` is its
  `brand/svg/number-grove-app-icon.svg` (same SHA-256) and its light palette
  is that home's values. Its dark palette, `tag` and `highlight` tints are
  not in that home yet and are picked in `content/apps/number-grove.json`;
  replace them when the home holds them.
- The privacy page adds the publisher, rights and contact sections from
  [content/publisher.json](content/publisher.json); the app supplies only what
  it does with data.
- For apps hosted here without their own site, the terms of use are shared: [src/terms.ts](src/terms.ts).

## Commands

```bash
bun install          # bootstrap
bun run build        # write dist/ and run both artifact scans
bun run check:public # re-scan all files for disclosure violations
bun run check:english # re-scan the default English HTML and JSON for regional copy
bun run check        # lint, type check, tests
```

CI runs `bun run check` and the build on GitHub's free standard hosted runners
(`ubuntu-latest`), which a public repository may use; the merge queue requires
the single `ci-ok` check. An `identifiers` job checks the lines a pull request
or merge group adds for id generators and primary keys that are not UUIDv7.
A `chat-senders` job fails a change that adds a direct chat-API host outside
the shared allow-list; chat messages go through Notify.

### Optional signed LiveOps notices

The static build makes no LiveOps network requests. Leave both inputs unset for
ordinary pages. To embed a notice, set these build environment variables (or
Docker build arguments) together:

- `LIVEOPS_PUBLIC_KEY`: trusted Ed25519 public key, base64 DER SPKI, pinned by
  the build operator independently of the notice source.
- `LIVEOPS_MANIFEST`: `base64(payload).base64(signature)` (standard padded
  base64, 32768 characters total at most). Sign the exact UTF-8 JSON bytes
  outside the build. The payload must contain `purpose` equal to
  `publisher-pages/liveops/v1`, `catalogSha256` (lowercase hex SHA-256 of
  the exact generated `dist/apps/index.json`, including its final newline),
  `expiresAt` (Unix seconds), and `notices` such as `{"en":"New levels available"}`.

Invalid or partial inputs abort the build. Each notice is escaped text (up to
280 UTF-16 code units) on its locale's catalog only. Expiry gates publication,
not display: rebuild and redeploy without the notice to remove it. Do not reuse
a cached Docker build layer when checking expiry; use `docker build --no-cache`.

`Dockerfile` builds the pages, packs `dist/` into an immutable `SXPK` bundle
(`scripts/pack-dist.ts`), and serves it from a `FROM scratch` image running
the pure-Silex zero-libc static server (`server/publisher-pages-sx`) on port
8080; `sylphx.toml` deploys it on Sylphx Hosting.

`server/rodata_x86_64.s` and `server/policy.sx` send a strict Content Security
Policy on every response:
`default-src 'none'; style-src 'self'`, with `script-src 'none'` except on
the nine catalog routes (search and category filters) and app landing pages
(return to the preceding catalog). Both use deferred local scripts. All listings and section links work without JavaScript. No
inline script, `<style>`, `style=` attribute or event handler is permitted.

`bun run test:browser` checks the running `FROM scratch` container at
`localhost:8080` (or `CATALOG_ORIGIN`). Use `bunx playwright-core install --no-shell chromium`,
or set `CHROMIUM_PATH` to an installed Chromium binary.

## The publisher's look

The publisher's own look is not drawn here: it is the company brand home,
[SylphxAI/brand](https://github.com/SylphxAI/brand), copied in byte for byte.
Nothing in this repository redraws a logo, re-letters the name or picks a
colour.

- `scripts/sync-brand.sh <brand checkout>` copies the token sheet, the font
  loader with its Inter and JetBrains Mono files, the two header lockups and the browser icons
  into `vendor/brand/`, then writes `vendor/brand/SOURCE`: the commit it copied
  from and each file's sha256.
  Run the script in the pull request that needs new brand files; **never edit
  `vendor/brand/` by hand**, and never add a brand file that the home does not
  have.
- `src/site.css` names no colour and no face of its own: `:root` points the
  site's names at the home's roles (`--bg: var(--sx-background)`,
  `--fg: var(--sx-text)`, `--accent: var(--sx-accent)`, …), so the palette is
  the home's by construction. An app's `theme.css` overrides those same names
  for its own pages.
- Pages link the home's own sheets as files, each served exactly as vendored:
  `/apps/_assets/brand/tokens/brand.css`, then
  `/apps/_assets/brand/fonts/fonts.css`, then this site's
  `/apps/_assets/site.css`. Only the hub adds `directory.css`, and only app
  landing pages add `landing.css`. The font loader names its `.woff2` files relatively,
  so the faces travel beside it under `/apps/_assets/brand/fonts/` and load
  from this origin with no build-time rewrite.
- The header is the home's lockup: `sylphx-lockup-colour.svg`, with
  `sylphx-lockup-colour-on-dark.svg` as a `<picture>` source for
  `prefers-color-scheme: dark` — a media source rather than a CSS switch,
  because an inline style would break the CSP. It is 26 px high (103 px wide,
  above the home's 88 px minimum), and its alt text is "Sylphx".
- `tests/brand.test.ts` fails if a vendored file differs from its recorded
  sha256, if `vendor/brand/` holds anything besides the recorded files, if a
  colour literal appears in this repository's own CSS, if the served font
  loader is not byte for byte the home's or a face it names is missing beside
  it, or if a page points at a brand file the build does not serve.
