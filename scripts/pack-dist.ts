import { createHash } from 'node:crypto'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { extname, join, relative, resolve } from 'node:path'

/**
 * Pack a static build directory into an immutable, sorted, 8-byte-aligned SXPK v1
 * bundle served directly from read-only mmap by `server/publisher-pages-sx`.
 */
export const SXPK_MAGIC = 0x4b505853
export const SXPK_VERSION = 1
export const SXPK_HEADER_BYTES = 32
export const SXPK_ENTRY_BYTES = 64

export const FLAG_CATALOG_SWR = 1 << 0
export const FLAG_TTL_1H = 1 << 1
export const FLAG_TTL_5M = 1 << 2
export const FLAG_SCRIPT_SELF = 1 << 3
export const FLAG_CORS_JSON = 1 << 4
export const FLAG_IS_INDEX_JSON = 1 << 5

const CATALOG_LOCALE_RE = /^\/apps(?:\/(?:de|es|fr|ja|ko|pt-br|zh-hans|zh-hant))?$/
const CATALOG_HTML_RE = /^\/apps(?:\/(?:de|es|fr|ja|ko|pt-br|zh-hans|zh-hant))?\/index\.html$/
const APP_LANDING_RE = /^\/apps\/(?:zh-hant\/)?(?:number-grove|vozzy)$/
const WELL_KNOWN_RE = /^\/\.well-known\/(?:apple-app-site-association|assetlinks\.json)$/

const CONTENT_TYPES: Record<string, number> = {
	'.html': 0,
	'.htm': 0,
	'.css': 1,
	'.js': 2,
	'.mjs': 2,
	'.json': 3,
	'.svg': 4,
	'.png': 5,
	'.webp': 6,
	'.ico': 7,
	'.woff2': 8,
	'.woff': 9,
	'.txt': 10,
	'.webmanifest': 11,
	'.xml': 12,
	'.jpg': 14,
	'.jpeg': 14,
	'.wasm': 15,
}

export function contentTypeId(route: string): number {
	if (route === '/.well-known/apple-app-site-association') return 3
	return CONTENT_TYPES[extname(route).toLowerCase()] ?? 13
}

export function routePolicyFlags(route: string): number {
	let flags = 0
	const isCatalogHtml = CATALOG_LOCALE_RE.test(route) || CATALOG_HTML_RE.test(route)
	const isIndexJson = route === '/apps/index.json'
	if (isCatalogHtml || isIndexJson) flags |= FLAG_CATALOG_SWR
	if (WELL_KNOWN_RE.test(route) || route.startsWith('/apps/_assets/')) flags |= FLAG_TTL_1H
	else if (!isCatalogHtml && !isIndexJson && route !== '/apps/404.html') flags |= FLAG_TTL_5M
	if (CATALOG_LOCALE_RE.test(route) || APP_LANDING_RE.test(route)) flags |= FLAG_SCRIPT_SELF
	if (isIndexJson) flags |= FLAG_CORS_JSON | FLAG_IS_INDEX_JSON
	return flags
}

interface RawAsset {
	rel: string
	body: Uint8Array
	etag: string
	ctype: number
}

interface PackEntry {
	route: string
	routeBytes: Uint8Array
	asset: RawAsset
	flags: number
	bodyOff: number
	etagOff: number
	pathOff: number
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
	const n = Math.min(a.length, b.length)
	for (let i = 0; i < n; i++) {
		const diff = (a[i] ?? 0) - (b[i] ?? 0)
		if (diff !== 0) return diff
	}
	return a.length - b.length
}

async function collectFiles(root: string, dir = root): Promise<string[]> {
	const out: string[] = []
	const entries = await readdir(dir, { withFileTypes: true })
	for (const entry of entries) {
		const full = join(dir, entry.name)
		if (entry.isDirectory()) {
			out.push(...(await collectFiles(root, full)))
		} else if (entry.isFile()) {
			out.push(relative(root, full).replaceAll('\\', '/'))
		} else {
			throw new Error(`Refusing non-regular file in dist: ${full}`)
		}
	}
	return out.sort()
}

export async function packDist(
	distDir: string,
	outPath: string,
): Promise<{
	entries: number
	assets: number
	bytes: number
}> {
	const encoder = new TextEncoder()
	const rels = await collectFiles(distDir)
	if (rels.length === 0) throw new Error(`dist directory is empty: ${distDir}`)

	const assets = new Map<string, RawAsset>()
	const routeMap = new Map<string, { asset: RawAsset; route: string }>()

	for (const rel of rels) {
		const full = join(distDir, rel)
		const st = await stat(full)
		if (!st.isFile()) throw new Error(`Not a regular file: ${full}`)
		const body = new Uint8Array(await readFile(full))
		const digest = createHash('sha256').update(body).digest('hex').slice(0, 16)
		const canonicalRoute = `/${rel}`
		const asset: RawAsset = {
			rel,
			body,
			etag: `"${digest}"`,
			ctype: contentTypeId(canonicalRoute),
		}
		assets.set(rel, asset)

		if (rel === 'index.html') {
			routeMap.set('/', { asset, route: '/' })
			routeMap.set('/index.html', { asset, route: '/index.html' })
		} else if (rel.endsWith('/index.html')) {
			const dirRoute = `/${rel.slice(0, -'/index.html'.length)}`
			routeMap.set(dirRoute, { asset, route: dirRoute })
			routeMap.set(canonicalRoute, { asset, route: canonicalRoute })
		} else {
			routeMap.set(canonicalRoute, { asset, route: canonicalRoute })
		}
	}

	const entries: PackEntry[] = [...routeMap.values()]
		.map(({ route, asset }) => ({
			route,
			routeBytes: encoder.encode(route),
			asset,
			flags: routePolicyFlags(route),
			bodyOff: 0,
			etagOff: 0,
			pathOff: 0,
		}))
		.sort((a, b) => compareBytes(a.routeBytes, b.routeBytes))

	if (entries.length > 65536) throw new Error(`Too many entries: ${entries.length}`)
	for (let i = 1; i < entries.length; i++) {
		const prev = entries[i - 1]
		const curr = entries[i]
		if (prev && curr && compareBytes(prev.routeBytes, curr.routeBytes) >= 0) {
			throw new Error(`Duplicate or unsorted route: ${curr.route}`)
		}
	}

	const dataStart = SXPK_HEADER_BYTES + entries.length * SXPK_ENTRY_BYTES
	const chunks: Uint8Array[] = []
	let cursor = dataStart
	const append = (bytes: Uint8Array): number => {
		const off = cursor
		chunks.push(bytes)
		cursor += bytes.length
		return off
	}
	const align8 = () => {
		const pad = (8 - (cursor & 7)) & 7
		if (pad > 0) append(new Uint8Array(pad))
	}

	const bodyOffByRel = new Map<string, number>()
	const etagOffByRel = new Map<string, number>()
	for (const asset of assets.values()) {
		align8()
		etagOffByRel.set(asset.rel, append(encoder.encode(asset.etag)))
		align8()
		bodyOffByRel.set(asset.rel, append(asset.body))
	}

	for (const entry of entries) {
		entry.pathOff = append(entry.routeBytes)
		entry.etagOff = etagOffByRel.get(entry.asset.rel) ?? 0
		entry.bodyOff = bodyOffByRel.get(entry.asset.rel) ?? 0
	}

	const notFoundIdx = entries.findIndex((e) => e.route === '/apps/404.html')
	const header = new Uint8Array(SXPK_HEADER_BYTES)
	const hv = new DataView(header.buffer)
	hv.setUint32(0, SXPK_MAGIC, true)
	hv.setUint32(4, SXPK_VERSION, true)
	hv.setUint32(8, entries.length, true)
	hv.setUint32(12, 0, true)
	hv.setBigUint64(16, notFoundIdx >= 0 ? BigInt(notFoundIdx) : 0xffffffffffffffffn, true)
	hv.setBigUint64(24, BigInt(cursor), true)

	const table = new Uint8Array(entries.length * SXPK_ENTRY_BYTES)
	const tv = new DataView(table.buffer)
	for (let i = 0; i < entries.length; i++) {
		const e = entries[i]
		if (!e) continue
		const base = i * SXPK_ENTRY_BYTES
		tv.setUint32(base + 0, e.pathOff, true)
		tv.setUint32(base + 4, e.routeBytes.length, true)
		tv.setBigUint64(base + 8, BigInt(e.bodyOff), true)
		tv.setBigUint64(base + 16, BigInt(e.asset.body.length), true)
		tv.setBigUint64(base + 24, BigInt(e.etagOff), true)
		tv.setUint32(base + 32, e.asset.etag.length, true)
		tv.setUint32(base + 36, e.asset.ctype, true)
		tv.setUint32(base + 40, e.flags, true)
	}

	const out = new Uint8Array(cursor)
	out.set(header, 0)
	out.set(table, SXPK_HEADER_BYTES)
	let off = dataStart
	for (const chunk of chunks) {
		out.set(chunk, off)
		off += chunk.length
	}
	if (off !== cursor) throw new Error(`Internal SXPK size mismatch: ${off} != ${cursor}`)

	await writeFile(outPath, out)
	return { entries: entries.length, assets: assets.size, bytes: cursor }
}

if (import.meta.main) {
	const distDir = resolve(process.argv[2] ?? 'dist')
	const outPath = resolve(process.argv[3] ?? 'dist.pack')
	const res = await packDist(distDir, outPath)
	console.log(`SXPK packed ${res.assets} assets (${res.entries} routes) -> ${outPath} (${res.bytes} bytes)`)
}
