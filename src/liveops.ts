import { createHash, createPublicKey, verify } from 'node:crypto'
import { LOCALES, type LocalizedText } from './locales'

function decode(value: string) {
	const bytes = Buffer.from(value, 'base64')
	if (!bytes.length || bytes.toString('base64') !== value) throw new Error('Invalid LiveOps base64')
	return bytes
}

/** No unsigned fallback. The build operator supplies the trust anchor independently of the manifest. */
export function liveOpsNotices(
	catalog: string,
	publicKey?: string,
	manifest?: string,
): Partial<LocalizedText> {
	if (publicKey === undefined && manifest === undefined) return {}
	if (!publicKey || !manifest || manifest.length > 32768) throw new Error('Invalid LiveOps configuration')
	const key = createPublicKey({ key: decode(publicKey), format: 'der', type: 'spki' })
	const [body, signature, ...extra] = manifest.split('.')
	if (!body || !signature || extra.length || key.asymmetricKeyType !== 'ed25519')
		throw new Error('Invalid LiveOps envelope')
	const payload = decode(body)
	const sig = decode(signature)
	if (sig.length !== 64 || !verify(null, payload, key, sig)) throw new Error('Invalid LiveOps signature')
	const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(payload))
	if (
		data?.purpose !== 'publisher-pages/liveops/v1' ||
		data.catalogSha256 !== createHash('sha256').update(catalog).digest('hex') ||
		!Number.isSafeInteger(data.expiresAt) ||
		data.expiresAt <= Date.now() / 1000
	)
		throw new Error('Expired or mismatched LiveOps manifest')
	const notices = data.notices
	if (!notices || typeof notices !== 'object' || Array.isArray(notices) || !Object.keys(notices).length)
		throw new Error('Missing LiveOps notices')
	for (const [locale, text] of Object.entries(notices)) {
		if (!LOCALES.some((l) => l === locale) || typeof text !== 'string' || !text.trim() || text.length > 280)
			throw new Error('Invalid LiveOps notice')
	}
	return notices
}
