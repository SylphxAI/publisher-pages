import { readdir, readFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'

// Only these intentionally published source links belong on the consumer hub.
// A repo in the same org is not public merely because its URL is on github.com.
const PUBLIC_REPOS = new Set(['brand', 'firestore_odm', 'lockdocs', 'readme-mark', 'repomap'])
const REPO = /(?<![a-z0-9])sylphxai\/([a-z0-9_.-]+)(\/[a-z0-9_.-]+)?/gi

const RULES = [
	['other entity', /(?<![a-z0-9])(?:cubeage|epiow|ozyrix|sunbreak|hkmt|big2|mahjong|boshiho)(?![a-z0-9])/i],
	[
		'internal infrastructure',
		/(?<![a-z0-9])(?:(?:keel|anyagents|de-1|fr-1|talos|k8s|cilium|envoy|openbao|valkey|hetzner|ovh|epyc|llvmpipe|cloudflare)(?![a-z0-9])|ssr12)/i,
	],
	['edge rewrites', /<!--\/?email_off-->|\bdata-cfemail\b|\/cdn-cgi\//i],
	[
		'internal AI model or provider',
		/(?<![a-z0-9])(?:gemini-|gpt-|claude(?![a-z0-9])|deepseek|openai(?![a-z0-9])|anthropic(?![a-z0-9]))/i,
	],
	['runner path', /\/home\/runner\b|(?<![a-z0-9])agent-data(?![a-z0-9])/i],
	['commit ID', /(?<![a-f0-9])[a-f0-9]{40}(?![a-f0-9])/i],
	[
		'internal cost formula',
		/\b(?:fx[_-]rate|(?:gross[_ -])?margin[_-](?:rate|pct|formula)|(?:input|output)[_-]token[_-](?:cost|rate)|cost[_-]per[_-]token)\b/i,
	],
	[
		'credential',
		/\b(?:github_pat_[a-z0-9_]{20,}|gh[pousr]_[a-z0-9]{20,}|sk-(?:proj-)?[a-z0-9_-]{20,}|sk_(?:live|test)_[a-z0-9]{16,}|(?:AKIA|ASIA)[A-Z0-9]{16}|eyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+|bearer[ \t]+[a-z0-9._~+/-]{20,})\b/i,
	],
] as const

/** Check literal and ordinary escaped ASCII in public URLs, JSON and markup. */
function decodedAscii(value: string) {
	return value.replace(
		/\\u([\da-f]{4})|\\x([\da-f]{2})|&#x([\da-f]{1,6});|&#([0-9]{1,7});|%([\da-f]{2})|\\(\/)/gi,
		(match, u, x, htmlHex, htmlInt, urlHex, slash) => {
			if (slash) return slash
			const code = htmlInt ? Number(htmlInt) : Number.parseInt(u || x || htmlHex || urlHex, 16)
			return code >= 32 && code <= 126 ? String.fromCharCode(code) : match
		},
	)
}

export function disclosureRules(value: string): string[] {
	const rules = new Set<string>()
	for (const text of [value, decodedAscii(value)]) {
		for (const [label, pattern] of RULES) if (pattern.test(text)) rules.add(label)
		for (const [, repo = '', subpath] of text.matchAll(REPO)) {
			if (subpath || !PUBLIC_REPOS.has(repo.replace(/\.+$/, '').toLowerCase()))
				rules.add('repository provenance')
		}
	}
	return [...rules]
}

const UTF8 = new TextDecoder('utf-8', { fatal: true })
const BYTE_TEXT = new TextDecoder('latin1')
// Extensions alone don't decide what gets read. Require valid UTF-8 for text
// artifacts; in binary assets inspect embedded printable strings instead of
// treating isolated byte coincidences inside compressed fonts/images as words.
const TEXT_FILE = /\.(?:html?|json|css|m?[jt]s|svg|txt|xml|map|webmanifest)$|\/apple-app-site-association$/i

function artifactRules(path: string, bytes: Uint8Array): string[] {
	if (TEXT_FILE.test(path)) return disclosureRules(UTF8.decode(bytes))
	try {
		const text = UTF8.decode(bytes)
		if (!text.includes('\0')) return disclosureRules(text)
	} catch (error) {
		if (!(error instanceof TypeError)) throw error
	}
	const rules = new Set<string>()
	for (const [text] of BYTE_TEXT.decode(bytes).matchAll(/[\x20-\x7e]{8,}/g)) {
		for (const rule of disclosureRules(text)) rules.add(rule)
	}
	return [...rules]
}

export async function scanPublicArtifacts(root: string) {
	let files = 0
	const violations: string[] = []
	async function walk(dir: string): Promise<void> {
		const entries = await readdir(dir, { withFileTypes: true })
		for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name === b.name ? 0 : 1))) {
			const path = join(dir, entry.name)
			const name = relative(root, path)
			const pathRules = disclosureRules(name)
			// Never echo the matching bytes or a forbidden token in a filename to CI logs.
			const label = pathRules.length ? '[redacted artifact path]' : JSON.stringify(name)
			if (pathRules.length) violations.push(`${label}: forbidden path (${pathRules.join(', ')})`)
			if (entry.isDirectory()) await walk(path)
			else if (entry.isFile()) {
				files++
				try {
					for (const rule of artifactRules(path, await readFile(path))) violations.push(`${label}: ${rule}`)
				} catch {
					violations.push(`${label}: unreadable artifact or invalid text encoding`)
				}
			} else violations.push(`${label}: expected a regular file or directory`)
		}
	}
	await walk(root)
	if (files === 0) violations.push('artifact tree contains no regular files')
	return { files, violations }
}

if (import.meta.main) {
	const root = resolve(process.argv[2] ?? join(import.meta.dir, '../dist'))
	try {
		const { files, violations } = await scanPublicArtifacts(root)
		if (violations.length) {
			console.error(`Public artifact gate failed (${files} files):\n${violations.join('\n')}`)
			process.exitCode = 1
		} else console.log(`Public artifact gate passed: ${files} files, 0 violations`)
	} catch {
		console.error('Public artifact gate could not read the artifact tree.')
		process.exitCode = 1
	}
}
