import { expect, test } from 'bun:test'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { loadSite, renderSite } from '../src/build'
import { liveOpsNotices } from '../src/liveops'

const site = await loadSite()
const catalog = (await renderSite(site)).get('apps/index.json') ?? ''
const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const key = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
const data = {
	purpose: 'publisher-pages/liveops/v1',
	catalogSha256: createHash('sha256').update(catalog).digest('hex'),
	expiresAt: Math.floor(Date.now() / 1000) + 3600,
	notices: { en: '<script>notice</script>' },
}
function envelope(overrides: Record<string, unknown> = {}) {
	const bytes = Buffer.from(JSON.stringify({ ...data, ...overrides }))
	return `${bytes.toString('base64')}.${sign(null, bytes, privateKey).toString('base64')}`
}

test('only verified localized text is embedded and the machine catalog is unchanged', async () => {
	const files = await renderSite(site, key, envelope())
	expect(files.get('apps/index.html')).toContain('<p>&lt;script&gt;notice&lt;/script&gt;</p>')
	expect(files.get('apps/de/index.html')).not.toContain('&lt;script&gt;notice')
	expect(files.get('apps/index.json')).toBe(catalog)
	expect(liveOpsNotices(catalog)).toEqual({})
})

test('partial configuration, unsigned, malformed and tampered envelopes abort publication', async () => {
	const signed = envelope()
	const [body, sig] = signed.split('.')
	expect(() => liveOpsNotices(catalog, undefined, signed)).toThrow()
	expect(() => liveOpsNotices(catalog, key)).toThrow()
	for (const invalid of [
		'',
		body,
		`${body}.${sig}!`,
		`${body}.AA==`,
		`${signed}.extra`,
		`${envelope({ notices: { en: 'changed' } }).split('.')[0]}.${sig}`,
	]) {
		await expect(renderSite(site, key, invalid)).rejects.toThrow()
	}
})

test('rejects signed but expired, cross-purpose, cross-catalog and invalid notices', () => {
	expect(() => liveOpsNotices(`${catalog} `, key, envelope())).toThrow()
	for (const override of [
		{ expiresAt: Math.floor(Date.now() / 1000) },
		{ purpose: 'another-site' },
		{ notices: {} },
		{ notices: { en: 42 } },
		{ notices: { unknown: 'test' } },
		{ notices: { en: 'x'.repeat(281) } },
	]) {
		expect(() => liveOpsNotices(catalog, key, envelope(override))).toThrow()
	}
})
