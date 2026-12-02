import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const CJK =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\u3000-\u303f\u30fc]/u
const REGIONAL = /\b(?:cantonese|mandarin|jyutping|pinyin|romaji|hong[\s_-]*kong|hkd)\b|\bhk\s*\$/iu

export function globalEnglishViolations(value: string): string[] {
	const decoded = value
		.replace(
			/\\u([\da-f]{4})|&#x([\da-f]{1,6});|&#([0-9]{1,7});|&(nbsp|dollar);/gi,
			(match, jsonHex, htmlHex, htmlInt, htmlName) => {
				if (htmlName) return htmlName.toLowerCase() === 'nbsp' ? ' ' : '$'
				const code = htmlInt ? Number(htmlInt) : Number.parseInt(jsonHex || htmlHex, 16)
				return code <= 0x10ffff ? String.fromCodePoint(code) : match
			},
		)
		.normalize('NFKC')
	const violations: string[] = []
	if (CJK.test(decoded)) violations.push('CJK script')
	if (REGIONAL.test(decoded)) violations.push('regional copy')
	return violations
}

if (import.meta.main) {
	const root = resolve(process.argv[2] ?? join(import.meta.dir, '../dist'))
	const paths = ['apps/index.html', 'apps/index.json']
	const results = await Promise.all(
		paths.map(async (path) => {
			const body = await readFile(join(root, path), 'utf8')
			return globalEnglishViolations(body).map((violation) => `${path}: ${violation}`)
		}),
	)
	const violations = results.flat()
	if (violations.length) {
		console.error(`Global English gate failed:\n${violations.join('\n')}`)
		process.exitCode = 1
	} else console.log('Global English gate passed: 2 files, 0 violations')
}
