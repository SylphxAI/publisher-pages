import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { globalEnglishViolations } from '../scripts/check-global-english'
import { loadSite, renderSite } from '../src/build'
import { escapeHtml, hubApps } from '../src/render'

const site = await loadSite()
const files = await renderSite(site)
const hubRoutes = {
	en: '/apps',
	de: '/apps/de',
	es: '/apps/es',
	fr: '/apps/fr',
	ja: '/apps/ja',
	ko: '/apps/ko',
	'pt-BR': '/apps/pt-br',
	'zh-Hans': '/apps/zh-hans',
	'zh-Hant': '/apps/zh-hant',
} as const
const origin = 'https://sylphx.com'
const textAt = (path: string) => {
	const body = files.get(path)
	if (body === undefined) throw new Error(`Missing built artifact: ${path}`)
	return body
}
const hub = (route: string) => textAt(`${route.slice(1)}/index.html`)

test('every hub has reciprocal self-canonicals, actual alternate paths, and an accessible language disclosure', () => {
	const expected = [...Object.entries(hubRoutes), ['x-default', '/apps'] as const].map(([tag, route]) => [
		tag,
		origin + route,
	])
	for (const [locale, path] of Object.entries(hubRoutes)) {
		const html = hub(path)
		expect(html).toContain(`<html lang="${locale}">`)
		expect(html).toContain(`<link rel="canonical" href="${origin}${path}">`)
		expect(
			[...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => m.slice(1)),
		).toEqual(expected)
		const disclosure = html.match(/<details class="language-picker">([\s\S]+?)<\/details>/)?.[1] ?? ''
		expect(disclosure).toMatch(/<summary>[^<]+/)
		expect(disclosure).toMatch(/<nav aria-label="[^"]+">/)
		expect(
			[
				...disclosure.matchAll(
					/<a href="([^"]+)" hreflang="([^"]+)" lang="[^"]+"(?: aria-current="page")?>[^<]+<\/a>/g,
				),
			].map((m) => [m[2], m[1]]),
		).toEqual(Object.entries(hubRoutes))
		expect(disclosure.match(/aria-current="page"/g)).toHaveLength(1)
		expect(disclosure).toContain(`href="${path}" hreflang="${locale}" lang="${locale}" aria-current="page"`)
	}
})

test('each hub carries localized page metadata, product summaries, and policy links', () => {
	const titles = new Set<string>()
	const descriptions = new Set<string>()
	for (const [locale, route] of Object.entries(hubRoutes) as [keyof typeof hubRoutes, string][]) {
		const html = hub(route)
		const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? ''
		const description = html.match(/<meta name="description" content="([^"]+)">/)?.[1] ?? ''
		expect(title).not.toBe('')
		expect(description).not.toBe('')
		titles.add(title)
		descriptions.add(description)
		for (const app of hubApps(site.apps)) {
			const summary = app.tagline[locale]
			if (locale !== 'en') expect(summary).not.toBe(app.tagline.en)
			expect(html).toContain(`id="app-${app.slug}-summary">${escapeHtml(summary)}</p>`)
		}
		for (const tool of site.tools) expect(html).toContain(escapeHtml(tool.summary[locale]))
		for (const policy of ['privacy', 'terms']) {
			expect(html).toContain(`href="${origin}/legal/${policy}" hreflang="en"`)
		}
	}
	expect(titles.size).toBe(9)
	expect(descriptions.size).toBe(9)
	expect(hub('/apps/de')).toContain('Datenschutzerklärung')
	expect(hub('/apps/ja')).toContain('プライバシーポリシー')
})

test('card links and structured data prefer a verified locale and label English handoffs', () => {
	const de = hub('/apps/de')
	const card = (slug: string) =>
		de.match(
			new RegExp(`<a class="app-card" [^>]+aria-labelledby="app-${slug}"[^>]*>[\\s\\S]+?<\\/a>`),
		)?.[0] ?? ''
	expect(card('pixzy')).toContain('href="https://pixzy.ai/de/"')
	expect(card('pixzy')).toContain('hreflang="de"')
	expect(card('pixzy')).not.toContain('Englischsprachige Website')
	for (const [slug, href] of [
		['mark', 'https://mark.sylphx.com'],
		['number-grove', '/apps/number-grove'],
	] as const) {
		expect(card(slug)).toContain(`href="${href}"`)
		expect(card(slug)).toContain('hreflang="en"')
		expect(card(slug)).toContain('Englischsprachige Website')
	}
	const data = JSON.parse(de.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)?.[1] ?? 'null')
	expect(data.itemListElement.map((entry: { item: { url: string } }) => entry.item.url)).toContain(
		'https://pixzy.ai/de/',
	)
	expect(data.itemListElement.map((entry: { item: { url: string } }) => entry.item.url)).toContain(
		`${origin}/apps/number-grove`,
	)
	const app = textAt('apps/number-grove/index.html')
	expect(app).not.toContain('hreflang="de"')
	expect(app).toContain('/apps/zh-hant/number-grove')
})

test('the English HTML and JSON use the same verified global Tachyn copy without regional bias', () => {
	const catalog = textAt('apps/index.json')
	const html = hub('/apps')
	for (const body of [html, catalog]) expect(globalEnglishViolations(body)).toEqual([])
	const entry = (JSON.parse(catalog) as { slug: string; summary: string }[]).find(
		(app) => app.slug === 'tachyn',
	)
	expect(entry?.summary).toContain('50+ languages')
	expect(html).toContain(escapeHtml(entry?.summary ?? 'missing Tachyn'))
})

test('Karozy describes optional pronunciation guides neutrally in its English edition', () => {
	const english = textAt('apps/karozy/index.html')
	expect(english).toContain('with optional phonetic pronunciation guides where supported')
	expect(globalEnglishViolations(english)).toEqual([])
})

test.each(['字', 'あ', 'カ', '한', 'ㄅ', '𠮷', '\\u6f22', '&#28450;', '&#xAC00;'])(
	'neutrality rejects literal and escaped CJK: %s',
	(value) => {
		expect(globalEnglishViolations(value)).toEqual(['CJK script'])
	},
)

test.each([
	'CANTONESE',
	'Mandarin',
	'Jyutping',
	'Pinyin',
	'Romaji',
	'Hong Kong',
	'Hong&nbsp;Kong',
	'HKD',
	'HK$',
	'hk&#36;',
])('neutrality rejects regional variants: %s', (value) => {
	expect(globalEnglishViolations(value)).toEqual(['regional copy'])
})

test('both well-known payloads retain the production baseline bytes', () => {
	const sha256 = (name: string) =>
		createHash('sha256')
			.update(textAt(`.well-known/${name}`))
			.digest('hex')
	expect(sha256('apple-app-site-association')).toBe(
		'8a4ecd8a25d61d3044191fe3c8bed9fc0976e05e5c24cef2d12527330ab58156',
	)
	expect(sha256('assetlinks.json')).toBe('37517e5f3dc66819f61f5a7bb8ace1921282415f10551d2defa5c3eb0985b570')
})
