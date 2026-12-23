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
console.log('Catalog ETag: GET 200, matched 304 (empty), unmatched 200; cache scope OK')
