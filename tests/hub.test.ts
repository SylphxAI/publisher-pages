import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadSite, renderSite } from '../src/build'
import { PLATFORM_SERVICES, validateApp } from '../src/content'
import { HUB } from '../src/hub-strings'
import { APP_LOCALES, LOCALES, localeSegment } from '../src/locales'
import { hubApps, runsOnSylphx } from '../src/render'

const site = await loadSite()
const files = await renderSite(site)
const index = JSON.parse(files.get('apps/index.json') ?? 'null') as Array<Record<string, unknown>>
const hub = files.get('apps/index.html') ?? ''

describe('/apps/index.json', () => {
	test('is a list of exactly slug, name, url, summary and services', () => {
		expect(Array.isArray(index)).toBe(true)
		expect(index.length).toBeGreaterThan(0)
		for (const entry of index) {
			expect(Object.keys(entry).sort()).toEqual(['name', 'services', 'slug', 'summary', 'url'])
			for (const key of ['slug', 'name', 'url', 'summary'] as const) {
				expect(typeof entry[key]).toBe('string')
				expect(entry[key]).not.toBe('')
			}
			expect(String(entry.url)).toMatch(/^https:\/\//)
			const services = entry.services as string[]
			expect(services.length).toBeGreaterThan(0)
			for (const service of services) expect(PLATFORM_SERVICES).toContain(service as never)
		}
	})

	test('lists the apps that run on Sylphx, first on the hub page and in the same order', () => {
		expect(index.map((e) => e.slug)).toEqual(runsOnSylphx(site.apps).map((a) => a.slug))
		expect(index.map((e) => e.slug)).toEqual(
			hubApps(site.apps)
				.slice(0, index.length)
				.map((a) => a.slug),
		)
		for (const entry of index) expect(hub).toContain(`href="${entry.url}"`)
	})

	test('slugs are unique', () => {
		expect(new Set(index.map((e) => e.slug)).size).toBe(index.length)
	})

	test('publishes the live Vozzy site without listing coming-soon or separate-entity products', () => {
		expect(index.find((entry) => entry.slug === 'vozzy')).toEqual({
			slug: 'vozzy',
			name: 'Vozzy',
			url: 'https://vozzy.ai',
			summary: 'Sing along on YouTube with real-time AI vocal removal on your device and synced lyrics.',
			services: ['Hosting', 'Auth', 'Money'],
		})
		const vozzy = site.apps.find((app) => app.slug === 'vozzy')
		if (!vozzy) throw new Error('missing Vozzy content')
		expect(runsOnSylphx([{ ...vozzy, availability: { status: 'coming-soon', stores: [] } }])).toEqual([])
		for (const slug of ['number-grove', 'nutri', 'epiow', 'ozyrix']) {
			expect(index.some((entry) => entry.slug === slug)).toBe(false)
		}
	})

	test('nginx serves public JSON with bounded stale revalidation and catalog-only read CORS', () => {
		const conf = readFileSync(join(import.meta.dir, '../nginx.conf'), 'utf8')
		const block = conf.split('location = /apps/index.json {')[1]?.split('\n  }')[0] ?? ''
		expect(block).toContain('application/json')
		expect(block).toContain('etag on;')
		expect(block).not.toContain('expires')
		expect(conf).toContain(String.raw`map "$status:$uri" $publisher_cache {
  default "no-transform";
  ~^(?:200|304):/apps(?:/(?:de|es|fr|ja|ko|pt-br|zh-hans|zh-hant))?/index\.html$ "public, max-age=300, stale-while-revalidate=60, no-transform";
  ~^(?:200|304):/apps/index\.json$ "public, max-age=300, stale-while-revalidate=60, no-transform";
}`)
		expect(block).toContain('if ($request_method = OPTIONS) { return 204; }')
		expect(conf).toContain('map $uri $catalog_cors_origin {\n  default "";\n  ~^/apps/index\\.json$ *;\n}')
		expect(conf).toContain(
			'map $catalog_cors_origin $catalog_cors_methods {\n  default "";\n  * "GET, HEAD, OPTIONS";\n}',
		)
		expect(conf).toContain('add_header Access-Control-Allow-Origin $catalog_cors_origin always;')
		expect(conf).toContain('add_header Access-Control-Allow-Methods $catalog_cors_methods always;')
		expect(conf).not.toContain('Access-Control-Allow-Credentials')
	})
})

describe('hub page', () => {
	test('leads with app outcomes and public platform cues, not service plumbing', () => {
		expect(hub).toContain('<h1>Find your next app</h1>')
		expect(hub).toContain('Explore apps for work, play and everyday life.')
		expect(hub).not.toMatch(/Runs on:|app-services/)
		for (const entry of index) expect(hub).toContain(String(entry.summary))
		expect(hub).not.toContain('directory-art')
	})

	test('carries a description, canonical and Open Graph tags', () => {
		expect(hub).toContain('<link rel="canonical" href="https://sylphx.com/apps">')
		expect(hub).toMatch(/<meta name="description" content="[^"]{60,}">/)
		expect(hub).toContain('<meta property="og:title" content="Find your next app · Sylphx">')
		expect(hub).toContain('<meta property="og:url" content="https://sylphx.com/apps">')
	})

	test('carries an ItemList of SoftwareApplication as JSON-LD', () => {
		const raw = hub.match(/<script type="application\/ld\+json">([^<]*)<\/script>/)?.[1] ?? ''
		const data = JSON.parse(raw)
		expect(data['@type']).toBe('ItemList')
		expect(data.itemListElement).toHaveLength(hubApps(site.apps).length)
		for (const [i, el] of data.itemListElement.entries()) {
			expect(el.item['@type']).toBe('SoftwareApplication')
			if (i < index.length) expect(el.item.url).toBe(index[i]?.url)
		}
	})

	test('the Traditional Chinese twin lists the same apps', () => {
		const zh = files.get('apps/zh-hant/index.html') ?? ''
		expect(zh).toContain('找到適合你的應用程式')
		expect(zh).not.toContain('運行於：Sylphx')
		expect(zh.match(/<a class="app-card"/g)?.length).toBe(hubApps(site.apps).length)
	})
})

const zhHub = files.get('apps/zh-hant/index.html') ?? ''
const card = (page: string, slug: string) =>
	page.match(new RegExp(`<a class="app-card" [^>]*aria-labelledby="app-${slug}"[^>]*>[\\s\\S]*?</a>`))?.[0] ??
	''

test('every card has a local product mark, one full-card link and a unique heading in both languages', () => {
	for (const page of [hub, zhHub]) {
		expect(page.match(/class="app-card"/g)).toHaveLength(hubApps(site.apps).length)
		for (const app of hubApps(site.apps)) {
			const html = card(page, app.slug)
			expect(html).toContain(`<h3 id="app-${app.slug}">`)
			expect(html).toContain(`class="app-mark" src="/apps/_assets/${app.slug}/${app.icon}" alt=""`)
			expect(html.match(/<a /g)).toHaveLength(1)
		}
	}
})

test('shared footers target local tools and the English partner application', () => {
	for (const locale of LOCALES) {
		const prefix = locale === 'en' ? 'apps' : `apps/${localeSegment(locale)}`
		expect(files.get(`${prefix}/index.html`)).toContain('id="catalog-tools"')
		const pages = ['', ...(locale === 'en' || locale === 'zh-Hant' ? ['/vozzy', '/vozzy/support'] : [])]
		for (const path of pages) {
			const footer = files.get(`${prefix}${path}/index.html`)?.split('<footer')[1]
			expect(footer).toContain(`href="/${prefix}#catalog-tools">${HUB[locale].openSource}</a>`)
			expect(footer).toContain(
				`href="https://partners.sylphx.com/apply" hreflang="en">${HUB[locale].apply}</a>`,
			)
		}
	}
})

test('all locales show only verified access modes, distinguishing previews from released apps', () => {
	for (const locale of LOCALES) {
		const slug = localeSegment(locale)
		const page = files.get(slug ? `apps/${slug}/index.html` : 'apps/index.html') ?? ''
		const copy = HUB[locale]
		for (const [app, label] of Object.entries({
			vozzy: copy.webDemo,
			luzzy: copy.web,
			mark: copy.web,
			'number-grove': copy.comingSoon,
			pixzy: copy.webStudio,
			spiron: copy.web,
			tachyn: `macOS · ${copy.iphoneBeta}`,
			tryit: copy.web,
			viszy: copy.web,
		}))
			expect(card(page, app)).toContain(`id="app-${app}-platform">${label}</span>`)
	}
})

// Brand artwork approved for the directory. Future identity changes update the bytes and this receipt together.
test('all nine brand marks retain the approved publisher artwork', () => {
	const approved = Object.fromEntries(
		`a7469d41e51bbe4ef425cfed5001da97129d6042ea981a43017b5f57c91cd281  vozzy/icon.svg
09a4d273c9446ae0f07169fcac9a12937a74e4fb9d400f4cf3c905282fe09cda  luzzy/hub-icon.png
bd06f725c92a2007200894b4151b436b4b73a78c5104b25b16ea577eb9200703  mark/hub-icon.png
1e721c2b9862e2b905074ba2eb805d44952228a51ef2cc9a3302aeca93848ea8  number-grove/icon.svg
5d05e8e1bc8a5e719a62d5519944a2d395a3a2dc37f06a360b9a082840f74b9b  pixzy/hub-icon.png
b730531c837adc0eb8b873cd688dbfe2d0387e17422a0bab1fdefa617fc55f92  spiron/hub-icon.png
a5459b5ac0add43404213168b257d7786b781b7a84e65bd9f1def72ff393e0f8  tachyn/hub-icon.png
73e7abd9e93ddc9707203ecda5e467f315bd2f48a8edd7c9387869033a28278c  tryit/hub-icon.png
33f1c3d3e7978f7d6107cdf199c0d7c6fb91c6f8c27901f77336c0e22fd6a094  viszy/hub-icon.png`
			.trim()
			.split('\n')
			.map((line) => line.split(/\s+/).reverse()),
	)
	for (const app of hubApps(site.apps)) {
		const path = `${app.slug}/${app.icon}`
		const bytes = readFileSync(join(site.contentDir, 'apps', path))
		expect(createHash('sha256').update(bytes).digest('hex'), path).toBe(approved[path])
	}
})

test('the Chinese hub links both its cards and JSON-LD to the verified locales or labels the English fallbacks', () => {
	const urls = {
		vozzy: 'https://vozzy.ai/zh-HK',
		luzzy: 'https://luzzy.chat/zh-Hant',
		mark: 'https://mark.sylphx.com',
		pixzy: 'https://pixzy.ai/zh-tw/',
		spiron: 'https://spiron.ai/zh-Hant',
		tachyn: 'https://tachyn.ai/zh-hk',
		tryit: 'https://tryit.fun/zh-HK',
		viszy: 'https://viszy.ai/zh-TW',
	}
	const raw = zhHub.match(/<script type="application\/ld\+json">([^<]*)<\/script>/)?.[1] ?? ''
	const data = JSON.parse(raw)
	for (const [slug, href] of Object.entries(urls)) {
		const html = card(zhHub, slug)
		expect(html).toContain(`href="${href}"`)
		expect(data.itemListElement.map((entry: { item: { url: string } }) => entry.item.url)).toContain(href)
		expect(html).toContain(`hreflang="${slug === 'mark' ? 'en' : 'zh-Hant'}"`)
		expect(html.includes('英文網站')).toBe(slug === 'mark')
	}
	const viszyDescription = '用一張相片，為網店製作商品圖和宣傳短片。'
	expect(card(zhHub, 'viszy')).toContain(`<p id="app-viszy-summary">${viszyDescription}</p>`)
	expect(
		data.itemListElement.find((entry: { item: { name: string } }) => entry.item.name === 'Viszy')?.item,
	).toMatchObject({
		url: urls.viszy,
		description: viszyDescription,
	})
	expect(card(hub, 'viszy')).toContain('href="https://viszy.ai"')
	expect(zhHub).not.toContain('建基於 Sylphx')
})

test('Number Grove links to the local landing, marked coming soon and with no service or store claims', () => {
	for (const [page, href, name, status] of [
		[hub, '/apps/number-grove', 'Number Grove', 'Coming soon'],
		[zhHub, '/apps/zh-hant/number-grove', '數字花園', '即將推出'],
	] as const) {
		const html = card(page, 'number-grove')
		expect(html).toContain(`href="${href}"`)
		expect(html).toContain(`>${name}</h3>`)
		expect(html).toContain(`id="app-number-grove-platform">${status}</span>`)
		expect(html).not.toMatch(/app-services|apps\.apple\.com|play\.google\.com/)
	}
	expect(hubApps(site.apps).at(-1)?.slug).toBe('number-grove')
})

test('Pixzy cleans up Google Photos and restores photos; product photography belongs to Viszy', () => {
	const pixzy = index.find((e) => e.slug === 'pixzy')
	expect(pixzy?.name).toBe('Pixzy')
	expect(pixzy?.url).toBe('https://pixzy.ai')
	expect(String(pixzy?.summary)).toContain('Google Photos on-device')
	expect(String(pixzy?.summary)).toContain('AI HD photo restore')
	for (const page of [hub, zhHub]) {
		expect(card(page, 'pixzy')).toContain('>Pixzy</h3>')
		expect(card(page, 'pixzy')).toContain('Google')
	}
	expect(card(zhHub, 'pixzy')).toContain('AI 高清相片修復')
	expect(card(zhHub, 'viszy')).toContain('用一張相片，為網店製作商品圖和宣傳短片')
})

describe('internal names', () => {
	test('no served file names an internal engine', () => {
		for (const [path, body] of files) {
			if (!/\.(html|json|txt)$/.test(path)) continue
			for (const name of ['Keel', 'Sylphx Money', 'AnyAgents']) {
				expect({ path, leaks: body.includes(name) }).toEqual({ path, leaks: false })
			}
		}
	})
})

describe('services field', () => {
	const base = {
		slug: 'x',
		name: { en: 'X', 'zh-Hant': 'X' },
		category: site.apps[0]?.category,
		tagline: site.apps[0]?.tagline,
		external: 'https://example.com',
	}
	test('rejects an unknown or empty list', () => {
		expect(() => validateApp({ ...base, services: ['Bogus'] }, 'content/apps/x.json')).toThrow(
			/unknown platform service/,
		)
		expect(() => validateApp({ ...base, services: [] }, 'content/apps/x.json')).toThrow(/non-empty list/)
	})
	test('rejects repository provenance in a public content record', () => {
		expect(() => validateApp({ ...base, source: { repo: 'private/repo' } }, 'content/apps/x.json')).toThrow(
			'must not include repository provenance',
		)
	})
	test('rejects invalid directory group and platform metadata', () => {
		expect(() =>
			validateApp({ ...base, catalog: { group: 'unknown', platforms: [] } }, 'content/apps/x.json'),
		).toThrow('invalid catalog group')
		expect(() =>
			validateApp({ ...base, catalog: { group: 'aiVoice', platforms: ['unknown'] } }, 'content/apps/x.json'),
		).toThrow('unknown catalog platform')
	})

	test('does not imply availability when an active entry has no verified access mode', () => {
		expect(() =>
			validateApp({ ...base, catalog: { group: 'aiVoice', platforms: [] } }, 'content/apps/x.json'),
		).toThrow('expected a verified catalog platform')
	})

	test('accepts known services', () => {
		expect(validateApp({ ...base, services: ['Hosting', 'AI'] }, 'content/apps/x.json').services).toEqual([
			'Hosting',
			'AI',
		])
	})
})

describe('Open-source tools', () => {
	const zh = files.get('apps/zh-hant/index.html') ?? ''
	test('lists each open-source developer tool with its link, in both languages', () => {
		expect(hub).toContain('<h2 id="catalog-tools-title">Open-source tools</h2>')
		expect(zh).toContain('<h2 id="catalog-tools-title">開放原始碼工具</h2>')
		for (const name of ['anymd', 'repomap', 'lockdocs', 'firestore_odm']) {
			expect(hub).toContain(`>${name}</h3>`)
			expect(zh).toContain(`>${name}</h3>`)
		}
		expect(hub).toContain('href="https://sylphxai.github.io/anymd/"')
		expect(hub).toContain('href="https://github.com/SylphxAI/lockdocs"')
	})
	test('names no internal agent tooling', () => {
		for (const name of ['anyagents', 'skills', 'mcp-kit']) {
			expect(hub).not.toContain(`>${name}</h3>`)
			expect(zh).not.toContain(`>${name}</h3>`)
		}
		expect(hub.toLowerCase()).not.toContain('anyagents')
	})
	test('a product with a card is not listed again as a tool', () => {
		for (const [en, hk] of [
			['https://mark.sylphx.com', 'https://mark.sylphx.com'],
			['https://pixzy.ai', 'https://pixzy.ai/zh-tw/'],
		]) {
			expect(hub.split(`href="${en}"`).length - 1).toBe(1)
			expect(zh.split(`href="${hk}"`).length - 1).toBe(1)
		}
		expect(hub).not.toContain('>Google Photos Delete Tool</h3>')
		expect(hub).not.toContain('>Pixzy</a> — ')
		expect(hub).not.toContain('>Mark</a> — ')
	})
	test('does not add an /open-source page', () => {
		expect(files.has('apps/open-source/index.html')).toBe(false)
		expect(files.has('open-source/index.html')).toBe(false)
	})
})

describe('Puzzled is now Tryit', () => {
	test('the hub lists Tryit at its own site and not Puzzled', () => {
		const tryit = index.find((e) => e.slug === 'tryit')
		expect(tryit?.url).toBe('https://tryit.fun')
		expect(index.some((e) => e.slug === 'puzzled')).toBe(false)
		expect(hub).not.toContain('Puzzled')
		expect(hub).not.toContain('puzzled.gg')
	})

	test("nginx sends Puzzled's former pages to the same page on tryit.fun", () => {
		const conf = readFileSync(join(import.meta.dir, '../nginx.conf'), 'utf8')
		/** The target of the `return 301` in the block for this exact location pattern. */
		const redirect = (pattern: string) => {
			const block = conf.split(`location ~ ^${pattern} {`)[1]
			return block?.slice(0, block.indexOf('}')).match(/return 301 ([^;]+);/)?.[1]
		}
		expect(redirect('/apps/puzzled/?$')).toBe('https://tryit.fun/')
		expect(redirect('/apps/puzzled/(privacy|terms|support)/?$')).toBe('https://tryit.fun/$1')
		expect(redirect('/apps/zh-hant/puzzled/?$')).toBe('https://tryit.fun/zh-HK')
		expect(redirect('/apps/zh-hant/puzzled/(privacy|terms|support)/?$')).toBe('https://tryit.fun/zh-HK/$1')
		// The redirects come before the trailing-slash rule, which would otherwise answer first.
		expect(conf.indexOf('location ~ ^/apps/puzzled')).toBeLessThan(conf.indexOf('location ~ ^(/.+)/$'))
	})
})

test('Vozzy has bilingual publisher pages with support and authoritative policy links', () => {
	for (const locale of APP_LOCALES) {
		const zh = locale === 'zh-Hant'
		const prefix = zh ? 'apps/zh-hant/vozzy' : 'apps/vozzy'
		const product = zh ? 'https://vozzy.ai/zh-HK' : 'https://vozzy.ai'
		for (const path of ['', '/privacy', '/terms', '/support']) {
			const page = files.get(`${prefix}${path}/index.html`) ?? ''
			expect(page).toContain(`<html lang="${locale}">`)
			expect(page).toContain('Sylphx Limited')
			expect(page).toContain('mailto:hi@sylphx.com')
			if (path !== '/support') expect(page).toContain(`href="${product}${path}"`)
		}
		expect(files.get(`${prefix}/support/index.html`)).toContain('mailto:hi@sylphx.com?subject=Vozzy')
	}
})

test('standalone publisher pages require same-site legal links in both languages', () => {
	const app = site.apps.find((app) => app.slug === 'vozzy')
	if (!app?.publisherPages) throw new Error('missing Vozzy publisher pages')
	const file = 'content/apps/vozzy.json'
	const { privacy, terms } = app.publisherPages
	expect(() => validateApp({ ...app, publisherPages: { terms, privacy: { en: privacy.en } } }, file)).toThrow(
		/missing zh-Hant/,
	)
	expect(() =>
		validateApp(
			{ ...app, publisherPages: { terms, privacy: { ...privacy, en: 'https://example.com' } } },
			file,
		),
	).toThrow(/expected a policy URL on the external site/)
})
