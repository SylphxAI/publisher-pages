import assert from 'node:assert/strict'

import { LOCALES, localeSegment } from '../src/locales'

const origin = process.env.CATALOG_ORIGIN ?? 'http://localhost:8080'
const url = `${origin}/apps/index.json`
const response = await fetch(url)
assert.equal(response.status, 200)
const etag = response.headers.get('etag')
assert.ok(etag)
const cached = await fetch(url, { headers: { 'If-None-Match': etag } })
assert.equal(cached.status, 304)
assert.equal(await cached.text(), '')
for (const res of [response, cached]) {
	assert.equal(
		res.headers.get('cache-control'),
		'public, max-age=300, stale-while-revalidate=60, no-transform',
	)
	assert.equal(res.headers.get('etag'), etag)
	assert.equal(res.headers.get('access-control-allow-origin'), '*')
	assert.ok(res.headers.has('content-security-policy'))
}
for (const locale of LOCALES) {
	const segment = localeSegment(locale)
	const path = segment ? `/apps/${segment}` : '/apps'
	const page = await fetch(origin + path)
	assert.equal(page.status, 200)
	assert.equal(page.headers.get('cache-control'), response.headers.get('cache-control'))
	assert.ok((await page.text()).includes(`<html lang="${locale}">`))
}
const changed = await fetch(url, { headers: { 'If-None-Match': '"obsolete"' } })
assert.equal(changed.status, 200)
for (const res of [
	await fetch(`${origin}/apps/number-grove`),
	await fetch(url, { method: 'OPTIONS' }),
	await fetch(`${origin}/apps/missing.json`),
]) {
	assert.doesNotMatch(res.headers.get('cache-control') ?? '', /stale-while-revalidate/)
}
const healthHead = await fetch(`${origin}/healthz`, { method: 'HEAD' })
assert.equal(healthHead.status, 200)
assert.equal(healthHead.headers.get('content-length'), '3')
for (const wk of ['/.well-known/apple-app-site-association', '/.well-known/assetlinks.json']) {
	const res = await fetch(origin + wk, { redirect: 'manual' })
	assert.equal(res.status, 200)
	assert.match(res.headers.get('content-type') ?? '', /^application\/json/)
	assert.match(res.headers.get('cache-control') ?? '', /max-age=3600/)
}
for (const [src, dst] of [
	['/apps/puzzled', 'https://tryit.fun/'],
	['/apps/puzzled/privacy', 'https://tryit.fun/privacy'],
	['/apps/puzzled/terms', 'https://tryit.fun/terms'],
	['/apps/puzzled/support', 'https://tryit.fun/support'],
	['/apps/zh-hant/puzzled', 'https://tryit.fun/zh-HK'],
	['/apps/zh-hant/puzzled/privacy', 'https://tryit.fun/zh-HK/privacy'],
	['/apps/zh-hant/puzzled/terms', 'https://tryit.fun/zh-HK/terms'],
	['/apps/zh-hant/puzzled/support', 'https://tryit.fun/zh-HK/support'],
]) {
	for (const path of [src, `${src}/`]) {
		const res = await fetch(origin + path, { redirect: 'manual' })
		assert.equal(res.status, 301)
		assert.equal(res.headers.get('location'), dst)
	}
}
const slash = await fetch(`${origin}/apps/`, { redirect: 'manual' })
assert.equal(slash.status, 301)
assert.equal(slash.headers.get('location'), '/apps')
console.log('Catalog ETag, well-known, Puzzled/slash 301s, healthz & cache scope OK')
