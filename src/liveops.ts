import { createHash, createPublicKey, verify } from 'node:crypto'
import { LOCALES, type LocalizedText } from './locales'
import { loadLiveOpsPolicyWasm } from './silex/liveops-policy'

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
	const policy = loadLiveOpsPolicyWasm()
	if (!publicKey || !manifest || policy.liveops_manifest_size_ok(BigInt(manifest.length), 32768n) !== 1n)
		throw new Error('Invalid LiveOps configuration')
	const key = createPublicKey({ key: decode(publicKey), format: 'der', type: 'spki' })
	const [body, signature, ...extra] = manifest.split('.')
	if (!body || !signature || extra.length || key.asymmetricKeyType !== 'ed25519')
		throw new Error('Invalid LiveOps envelope')
	const payload = decode(body)
	const sig = decode(signature)
	if (policy.liveops_sig_len_ok(BigInt(sig.length)) !== 1n || !verify(null, payload, key, sig))
		throw new Error('Invalid LiveOps signature')
	const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(payload))
	const nowSec = BigInt(Math.floor(Date.now() / 1000))
	if (
		data?.purpose !== 'publisher-pages/liveops/v1' ||
		data.catalogSha256 !== createHash('sha256').update(catalog).digest('hex') ||
		!Number.isSafeInteger(data.expiresAt) ||
		data.expiresAt < 0 ||
		policy.liveops_not_expired(BigInt(data.expiresAt), nowSec) !== 1n
	)
		throw new Error('Expired or mismatched LiveOps manifest')
	const notices = data.notices
	if (!notices || typeof notices !== 'object' || Array.isArray(notices))
		throw new Error('Missing LiveOps notices')
	const entries = Object.entries(notices)
	if (policy.liveops_notice_count_ok(BigInt(entries.length), BigInt(LOCALES.length)) !== 1n)
		throw new Error('Missing LiveOps notices')
	for (const [locale, text] of entries) {
		if (
			!LOCALES.some((l) => l === locale) ||
			typeof text !== 'string' ||
			!text.trim() ||
			policy.liveops_notice_len_ok(BigInt(text.length), 280n) !== 1n
		)
			throw new Error('Invalid LiveOps notice')
	}
	return notices
}
