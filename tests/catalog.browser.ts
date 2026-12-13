import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { HUB } from '../src/hub-strings'
import { LOCALES, localeSegment } from '../src/locales'

const origin = process.env.CATALOG_ORIGIN ?? 'http://localhost:8080'
const screenshots = process.env.CATALOG_SCREENSHOTS
const paintBudgetMs = 1000
const artifact = new URL('web-vitals.iife.js', import.meta.resolve('web-vitals'))
const vitals = await readFile(artifact, 'utf8')
const browser = await chromium.launch({
	executablePath: process.env.CHROMIUM_PATH,
	channel: process.env.CHROMIUM_PATH ? undefined : 'chromium',
})

try {
	for (const viewport of [
		{ width: 1440, height: 900 },
		{ width: 390, height: 844 },
	]) {
		const mobile = viewport.width === 390
		const page = await browser.newPage({
			viewport,
			locale: 'en-US',
			hasTouch: mobile,
			reducedMotion: 'reduce',
		})
		const errors: string[] = []
		page.on('pageerror', (error) => errors.push(error.message))
		page.on('console', (message) => {
			if (message.type() === 'error') errors.push(message.text())
		})
		await page.addInitScript({
			content:
				vitals +
				";window.metrics={CLS:0}; for(const name of ['LCP','INP','CLS'])webVitals['on'+name](m=>window.metrics[name]=m.value,{reportAllChanges:true,durationThreshold:0});",
		})
		const response = await page.goto(`${origin}/apps`, { waitUntil: 'load' })
		assert.equal(response?.status(), 200)
		const search = page.getByRole('searchbox', { name: HUB.en.search })
		await search.waitFor()
		const count = page.getByRole('status')
		const total = await count.innerText()
		const visible = page.locator('[data-group]:visible')
		assert.equal(total, `${await visible.count()} results`)
		assert.equal(await page.locator('.directory-fallback').isVisible(), false)
		assert.equal(
			await page
				.locator('main img')
				.evaluateAll((images) => images.every((image) => (image as HTMLImageElement).naturalWidth > 0)),
			true,
		)
		const fold = await page.locator('#catalog-apps .app-card').evaluateAll((cards) => ({
			height: innerHeight,
			scrollY,
			cards: cards.map((card) => {
				const { top, bottom } = card.getBoundingClientRect()
				return { top, bottom }
			}),
		}))
		const fullyVisibleApps = fold.cards.filter(
			({ top, bottom }) => bottom > top && top >= 0 && bottom <= fold.height,
		).length
		assert.ok(
			fullyVisibleApps >= (mobile ? 3 : 6),
			`Only ${fullyVisibleApps} app cards fit above the fold: ${JSON.stringify(fold)}`,
		)
		if (screenshots) {
			await mkdir(screenshots, { recursive: true })
			await page.screenshot({ path: join(screenshots, mobile ? 'mobile-after.png' : 'desktop-after.png') })
		}

		// Chromium stops collecting LCP at the first trusted input. Observe a real
		// cold-navigation sample before sending keyboard or pointer input.
		await page.waitForFunction(() => 'LCP' in (window as unknown as { metrics: object }).metrics, undefined, {
			timeout: paintBudgetMs + 1000,
		})

		// Real Tab order through native language picker, search and first filter, then activate with Space.
		await page.keyboard.press('Tab') // skip link
		await page.keyboard.press('Tab') // brand
		await page.keyboard.press('Tab') // language picker
		assert.equal(
			await page.locator('.language-picker summary').evaluate((node) => node === document.activeElement),
			true,
		)
		await page.keyboard.press('Tab')
		assert.equal(
			await search.evaluate((node) => node === document.activeElement && node.matches(':focus-visible')),
			true,
		)
		await page.keyboard.press('Tab') // All
		await page.keyboard.press('Tab') // AI & Voice
		const ai = page.getByRole('button', { name: HUB.en.aiVoice })
		assert.equal(await ai.evaluate((node) => node === document.activeElement), true)
		await page.keyboard.press('Space')
		assert.equal(await ai.getAttribute('aria-pressed'), 'true')
		assert.equal(await page.locator('.directory-tools').isVisible(), false)
		assert.equal(await page.locator('[data-group]:visible:not([data-group="aiVoice"])').count(), 0)

		await page.getByRole('button', { name: HUB.en.openSource, exact: true }).click()
		assert.equal(await page.locator('#catalog-apps').isVisible(), false)
		assert.equal(await page.getByRole('link', { name: 'Mark', exact: true }).isVisible(), true)
		await search.fill('STATS mark')
		assert.equal(await visible.count(), 1)
		assert.equal(await count.innerText(), '1 result')
		await search.fill('no-match-902237')
		assert.equal(await count.innerText(), '0 results')
		assert.equal(await visible.count(), 0)
		const reset = page.getByRole('button', { name: HUB.en.reset })
		await reset.focus()
		await page.keyboard.press('Enter')
		assert.equal(await search.evaluate((node) => node === document.activeElement), true)
		assert.equal(await count.innerText(), total)
		assert.equal(await search.inputValue(), '')
		assert.equal(await reset.isVisible(), false)
		assert.equal(
			await page
				.locator('.app-card')
				.first()
				.evaluate((node) => getComputedStyle(node).transitionDuration),
			'0s',
		)
		const targets = page
			.locator('main button, main input, main a.app-card, main a.tool-card')
			.filter({ visible: true })
		assert.equal(
			await targets.evaluateAll((nodes) =>
				nodes.every((node) => {
					const { width, height } = node.getBoundingClientRect()
					return width >= 44 && height >= 44
				}),
			),
			true,
		)
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)

		// Flush actual Event Timing entries, not handler time; exclude no samples from the gate.
		await page.waitForFunction(() => 'INP' in (window as unknown as { metrics: object }).metrics)
		const metrics = await page.evaluate(
			() => (window as unknown as { metrics: Record<string, number> }).metrics,
		)
		console.log(
			JSON.stringify({
				viewport,
				revision: response?.headers()['x-sylphx-revision-sha'],
				fullyVisibleApps,
				...metrics,
			}),
		)
		assert.ok(metrics.LCP && metrics.LCP < paintBudgetMs, 'LCP must be measured and < 1000 ms')
		assert.ok(metrics.INP !== undefined && metrics.INP < 50, 'INP must be measured and < 50 ms')
		assert.equal(metrics.CLS, 0)
		assert.deepEqual(errors, [])
		const length = () => page.evaluate(() => history.length)
		const baseline = await length()
		const games = page.locator('button[value="gamesLearning"]')
		await games.click()
		const filtered = `${origin}/apps?category=gamesLearning`
		assert.equal(page.url(), filtered)
		await page.reload()
		const checkGames = async () => {
			assert.equal(await games.getAttribute('aria-pressed'), 'true')
			assert.deepEqual(await page.locator('.app-card:visible h3').allTextContents(), [
				'Tryit',
				'Number Grove',
			])
			assert.equal(await count.innerText(), '2 results')
		}
		await checkGames()
		assert.equal(await length(), baseline)
		for (const back of ['browser', 'link']) {
			await page.evaluate(() => window.scrollTo(0, 160))
			const y = await page.evaluate(() => scrollY)
			if (mobile) assert.ok(y > 0)
			await page.getByRole('link', { name: 'Number Grove', exact: true }).click()
			await page.waitForURL(`${origin}/apps/number-grove`)
			assert.equal(await length(), baseline + 1)
			if (back === 'browser') await page.goBack()
			else {
				await page.reload()
				await page.locator('.crumbs a').first().click()
			}
			await page.waitForURL(filtered, { timeout: 5000 })
			await checkGames()
			assert.equal(await length(), baseline + 1)
			assert.equal(await page.evaluate(() => scrollY), y)
			console.log({ viewport, back, y, filtered })
		}
		await page.goto(`${origin}/apps`)
		assert.equal(await count.innerText(), total)
		assert.deepEqual(errors, [])
		await page.close()
	}

	const localized = await browser.newPage({ viewport: { width: 390, height: 844 } })
	for (const locale of LOCALES) {
		const segment = localeSegment(locale)
		const path = segment ? `/apps/${segment}` : '/apps'
		const response = await localized.goto(origin + path)
		assert.equal(response?.status(), 200)
		assert.match(response?.headers()['content-security-policy'] ?? '', /script-src 'self'; style-src 'self'/)
		assert.equal(await localized.locator('html').getAttribute('lang'), locale)
		const search = localized.getByRole('searchbox', { name: HUB[locale].search })
		await search.fill(locale === 'fr' ? 'karaoke' : 'Vozzy') // Also match the accented French label.
		assert.equal(await localized.locator('[data-group]:visible').count(), 1, locale)
		assert.equal(await localized.locator('.app-card:visible h3').innerText(), 'Vozzy')
		assert.equal(await localized.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, locale)
	}
	await localized.locator('.language-picker summary').click()
	await localized.locator('.language-picker [hreflang="de"]').click()
	assert.equal(new URL(localized.url()).pathname, '/apps/de')
	const direct = await browser.newPage()
	await direct.goto(`${origin}/apps/number-grove`)
	await direct.locator('.crumbs a').first().click()
	assert.equal(direct.url(), `${origin}/apps`)
	await direct.close()
	const nonCatalog = await localized.goto(`${origin}/apps/number-grove/privacy`)
	assert.match(nonCatalog?.headers()['content-security-policy'] ?? '', /script-src 'none'/)
	await localized.close()

	for (const javaScriptEnabled of [false, true]) {
		const fallback = await browser.newPage({ javaScriptEnabled, viewport: { width: 390, height: 844 } })
		if (javaScriptEnabled) await fallback.route('**/catalog.js', (route) => route.abort())
		await fallback.goto(`${origin}/apps`)
		assert.equal(await fallback.getByRole('searchbox').count(), 0)
		assert.equal(await fallback.locator('.directory-fallback').isVisible(), true)
		await fallback.locator('.directory-fallback a').last().click()
		assert.equal(new URL(fallback.url()).hash, '#catalog-tools')
		assert.equal(await fallback.getByRole('link', { name: 'Mark', exact: true }).isVisible(), true)
		assert.equal(await fallback.getByRole('link', { name: 'Number Grove', exact: true }).isVisible(), true)
		await fallback.close()
	}
	console.log(
		'Catalog Chromium checks passed: desktop, mobile, nine locales, strict CSP and no-script fallbacks.',
	)
} finally {
	await browser.close()
}
