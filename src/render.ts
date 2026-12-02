/**
 * Page rendering: plain HTML strings, one optional catalog script, no inline
 * script or style (the CSP in nginx.conf allows neither). Every URL the
 * pages use sits under a path the site is mounted at on sylphx.com
 * (`/apps` and the two app-link files), so the pages work
 * behind the path mount without any platform route of their own.
 */

import { BRAND_SHEETS, iconLinks, LOCKUP, LOCKUP_HEIGHT, LOCKUP_WIDTH } from './brand'
import {
	APP_GROUPS,
	type AppContent,
	PALETTE_KEYS,
	type Palette,
	type PaletteKey,
	type Picture,
	type Publisher,
	type Section,
	type Text,
	type Tool,
} from './content'
import { HUB } from './hub-strings'
import {
	APP_LOCALES,
	type AppLocale,
	ENGLISH_LANGUAGE_NAMES,
	LANGUAGE_NAMES,
	LOCALES,
	type Locale,
	localeSegment,
} from './locales'
import { UI } from './strings'
import { KEY_TERMS, TERMS_SECTIONS, TERMS_UPDATED } from './terms'

const PLATFORM_HOME: Partial<Record<Locale, string>> = {
	ja: '/ja',
	'zh-Hans': '/zh-hans',
	'zh-Hant': '/zh-hant-hk',
}

export const ASSET_PREFIX = '/apps/_assets'

/** The served path of an English path in `locale`. */
export function localized(locale: Locale, path: string): string {
	const segment = localeSegment(locale)
	if (segment === '') return path
	const [, prefix, ...rest] = path.split('/')
	return ['', prefix, segment, ...rest].join('/')
}

export function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;')
}

function fill(template: string, values: Record<string, string>): string {
	return template.replace(/\{(\w+)\}/g, (_, key: string) => {
		const value = values[key]
		if (value === undefined) throw new Error(`missing template value ${key}`)
		return value
	})
}

interface PageInput {
	locale: Locale
	locales: readonly Locale[]
	/** English path of this page, such as `/apps/number-grove`. */
	path: string
	title: string
	description: string
	body: string
	publisher: Publisher
	/** Mark a page that must not be indexed. */
	noindex?: boolean
	/** URL of the app's own colour sheet, if it sets colours. */
	themeSheet?: string
	/** A wider content column, for landing pages with sections. */
	wide?: boolean
	/** Browseable directory with optional client-side discovery. */
	directory?: boolean
	/** Social preview image (absolute path under a mounted prefix). */
	image?: string
	/** Structured data, written as one `application/ld+json` block (a data block: the CSP has no script). */
	jsonLd?: unknown
}

const CSS_VAR: Record<PaletteKey, string> = {
	bg: '--bg',
	fg: '--fg',
	muted: '--muted',
	line: '--line',
	card: '--card',
	accent: '--accent',
	accentFg: '--accent-fg',
	tag: '--tag',
	highlight: '--highlight',
}

/**
 * The app's palette as custom properties over the shared sheet's defaults.
 * It is served as its own file, not an inline `<style>`, so the CSP in
 * nginx.conf needs no `'unsafe-inline'`.
 *
 * The app's own accent is also its accent *text*: unlike Sylphx, an app's
 * brand home names one accent rather than a fill and a text value.
 */
export function themeCss(theme: NonNullable<AppContent['theme']>): string {
	const vars = (p: Palette) =>
		[...PALETTE_KEYS.map((k) => `${CSS_VAR[k]}:${p[k]}`), `--accent-text:${p.accent}`].join(';')
	return `:root{${vars(theme.light)}}@media (prefers-color-scheme: dark){:root{${vars(theme.dark)}}}\n`
}

/** Served URL of an app's colour sheet, if the app sets colours. */
export function themeSheetUrl(app: AppContent): string | undefined {
	return app.theme ? assetUrl(app.slug, 'theme.css') : undefined
}

/** Served URL of an app asset file. */
export function assetUrl(slug: string, file: string): string {
	return `${ASSET_PREFIX}/${slug}/${file}`
}

export function page({
	locale,
	locales,
	path,
	title,
	description,
	body,
	publisher,
	noindex,
	themeSheet,
	wide,
	directory,
	image,
	jsonLd,
}: PageInput): string {
	const copy = HUB[locale]
	const canonical = `${publisher.site}${localized(locale, path)}`
	const alternates = locales
		.map((l) => `<link rel="alternate" hreflang="${l}" href="${publisher.site}${localized(l, path)}">`)
		.join('\n\t\t')
	const names = locale === 'en' ? ENGLISH_LANGUAGE_NAMES : LANGUAGE_NAMES
	const nameLanguage = (l: Locale) => (locale === 'en' ? 'en' : l)
	const switcher = locales
		.map(
			(l) =>
				`<li><a href="${localized(l, path)}" hreflang="${l}" lang="${nameLanguage(l)}"${l === locale ? ' aria-current="page"' : ''}>${names[l]}</a></li>`,
		)
		.join('')
	const footer = fill(copy.footer, {
		year: '2026',
		legal: escapeHtml(publisher.legalName),
		jurisdiction: escapeHtml(publisher.jurisdiction[locale]),
		number: escapeHtml(publisher.companyNumber),
		office: escapeHtml(publisher.registeredOffice),
	})
	const homePath = PLATFORM_HOME[locale]
	const home = homePath ? publisher.site + homePath : '/'
	const legalLinks =
		path === '/apps' && !noindex
			? ` <a href="${publisher.site}/legal/privacy" hreflang="en">${copy.privacy}</a> <a href="${publisher.site}/legal/terms" hreflang="en">${copy.terms}</a>`
			: ''
	return `<!doctype html>
<html lang="${locale}">
	<head>
		<meta charset="utf-8">
		<meta name="viewport" content="width=device-width, initial-scale=1">
		${iconLinks()}
		<title>${escapeHtml(title)}</title>
		<meta name="description" content="${escapeHtml(description)}">
		${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${canonical}">\n\t\t${alternates}\n\t\t<link rel="alternate" hreflang="x-default" href="${publisher.site}${path}">`}
		<meta property="og:title" content="${escapeHtml(title)}">
		<meta property="og:description" content="${escapeHtml(description)}">
		<meta property="og:url" content="${canonical}">
		<meta property="og:type" content="website">
		${image ? `<meta property="og:image" content="${publisher.site}${image}">\n\t\t` : ''}<meta name="color-scheme" content="light dark">
		<link rel="stylesheet" href="${BRAND_SHEETS.tokens}">
		<link rel="stylesheet" href="${BRAND_SHEETS.fonts}">
		<link rel="stylesheet" href="${ASSET_PREFIX}/site.css">${themeSheet ? `\n\t\t<link rel="stylesheet" href="${themeSheet}">` : ''}${jsonLd ? `\n\t\t<script type="application/ld+json">${JSON.stringify(jsonLd).replaceAll('<', '\\u003c')}</script>` : ''}${directory ? `\n\t\t<script src="${ASSET_PREFIX}/catalog.js" defer></script>` : ''}
	</head>
	<body${directory ? ' class="directory-page"' : ''}>
		<a class="skip" href="#main">${copy.skip}</a>
		<header class="bar">
			<a class="brand" href="${home}">
				<picture>
					<source srcset="${LOCKUP.dark}" media="(prefers-color-scheme: dark)">
					<img src="${LOCKUP.light}" alt="Sylphx" width="${LOCKUP_WIDTH}" height="${LOCKUP_HEIGHT}">
				</picture>
			</a>
			<details class="language-picker">
				<summary>${copy.language}: <span lang="${nameLanguage(locale)}">${names[locale]}</span></summary>
				<nav aria-label="${copy.language}"><ul>${switcher}</ul></nav>
			</details>
		</header>
		<main id="main"${directory ? ' class="directory"' : wide ? ' class="wide"' : ''}>
${body}
		</main>
		<footer class="foot">
			<nav><a href="${localized(locale, '/apps')}">${copy.title}</a> <a href="https://sylphx.com/open-source" hreflang="en">${copy.openSource}</a>${legalLinks} <a href="mailto:${publisher.contactEmail}">${publisher.contactEmail}</a></nav>
			<p>${footer}</p>
		</footer>
	</body>
</html>
`
}

function storeLabel(kind: 'app-store' | 'google-play' | 'web', locale: AppLocale): string {
	const labels = { 'app-store': UI.appStore, 'google-play': UI.googlePlay, web: UI.web }
	return labels[kind][locale]
}

/** The apps that name the Sylphx services they run on: `/apps/index.json`. */
export function runsOnSylphx(apps: AppContent[]): AppContent[] {
	return apps.filter((a) => (a.services?.length ?? 0) > 0 && a.availability?.status !== 'coming-soon')
}

/**
 * The apps the hub page lists: those that run on Sylphx, then the apps Sylphx
 * publishes here (its landing on this site) that do not run on Sylphx yet.
 */
export function hubApps(apps: AppContent[]): AppContent[] {
	const running = runsOnSylphx(apps)
	return [...running, ...apps.filter((a) => !running.includes(a) && a.external === undefined)]
}

/** Link to an existing localized destination or explicitly hand off to English. */
function appDestination(
	app: AppContent,
	publisher: Publisher,
	locale: Locale,
): { href: string; language: Locale } {
	if (app.external) {
		const href = locale === 'en' ? undefined : app.externalLocales?.[locale]
		return href === undefined ? { href: app.external, language: 'en' } : { href, language: locale }
	}
	const language = APP_LOCALES.some((l) => l === locale) ? locale : 'en'
	return { href: publisher.site + localized(language, `/apps/${app.slug}`), language }
}

const appName = (app: AppContent, locale: Locale) => app.name[locale] ?? app.name.en

/** `/apps/index.json`: the machine-readable hub, read by sylphx.com's home page. */
export function appsIndexJson(apps: AppContent[], publisher: Publisher): string {
	const entries = runsOnSylphx(apps).map((app) => ({
		slug: app.slug,
		name: app.name.en,
		url: appDestination(app, publisher, 'en').href,
		summary: app.tagline.en,
		services: app.services,
	}))
	return `${JSON.stringify(entries, null, '\t')}\n`
}

export function appsIndex(apps: AppContent[], tools: Tool[], locale: Locale, publisher: Publisher): string {
	const copy = HUB[locale]
	const listed = hubApps(apps)
	const t = (key: keyof typeof HUB.en) => escapeHtml(copy[key])
	const cards = (openSource: boolean) =>
		listed
			.filter((app) => (app.catalog?.group === 'openSource') === openSource)
			.map((app) => {
				const catalog = app.catalog
				if (!catalog || !app.icon)
					throw new Error(`Listed app ${app.slug} needs catalog metadata and an icon`)
				const { href: destination, language: handoffLanguage } = appDestination(app, publisher, locale)
				const href = app.external ? destination : new URL(destination).pathname
				const englishOnly = locale !== 'en' && handoffLanguage === 'en'
				const id = `app-${app.slug}`
				const platform =
					app.availability?.status === 'coming-soon'
						? t('comingSoon')
						: catalog.platforms.map((key) => (key === 'macos' ? 'macOS' : t(key))).join(' · ') ||
							t('available')
				return `			<li data-group="${catalog.group}">
				<a class="app-card" href="${escapeHtml(href)}" aria-labelledby="${id}" aria-describedby="${id}-summary ${id}-platform${englishOnly ? ` ${id}-language` : ''}"${(locale !== 'en' && app.external) || englishOnly ? ` hreflang="${handoffLanguage}"` : ''}>
					<img class="app-mark" src="${assetUrl(app.slug, app.icon)}" alt="" width="56" height="56" decoding="async">
					<span class="card-arrow" aria-hidden="true">${app.external ? '↗' : '→'}</span>
					<div class="app-card-copy">
						<span class="app-category">${escapeHtml(app.category[locale])}</span>
						<h3 id="${id}">${escapeHtml(appName(app, locale))}</h3>
						<p id="${id}-summary">${escapeHtml(app.tagline[locale])}</p>
					</div>
					<div class="app-card-meta"><span class="tag" id="${id}-platform">${platform}</span>${englishOnly ? `<span class="site-language" id="${id}-language">${t('englishSite')}</span>` : ''}</div>
				</a>
			</li>`
			})
			.join('\n')
	const toolList = tools
		.map(
			(tool) => `			<li data-group="openSource">
				<a class="tool-card" href="${escapeHtml(tool.url)}">
					<h3>${escapeHtml(tool.name)}</h3><span class="card-arrow" aria-hidden="true">↗</span>
					<p>${escapeHtml(tool.summary[locale])}</p>
				</a>
			</li>`,
		)
		.join('\n')
	const pills = (['all', ...APP_GROUPS] as const)
		.map(
			(group) =>
				`<button type="button" value="${group}" aria-pressed="${group === 'all'}">${t(group)}</button>`,
		)
		.join('')
	const total = listed.length + tools.length
	const body = `			<div class="directory-hero">
				<div>
					<h1>${t('title')}</h1>
					<p class="lede">${t('intro')}</p>
				</div>
				<svg class="directory-art" aria-hidden="true" viewBox="0 0 280 150" fill="none">
					<path d="M0 75H280M140 0v150M0 25H280M0 125H280M40 0v150M90 0v150M190 0v150M240 0v150" stroke="currentColor" opacity=".17"/>
					<circle cx="140" cy="75" r="60" stroke="currentColor" opacity=".4"/>
					<path d="M140 15c0 34 26 60 60 60-34 0-60 26-60 60 0-34-26-60-60-60 34 0 60-26 60-60Z" fill="currentColor"/>
					<circle cx="40" cy="75" r="5" fill="currentColor"/><circle cx="240" cy="75" r="5" fill="currentColor"/>
				</svg>
			</div>
			<div class="directory-browse">
				<nav class="directory-fallback" aria-label="${t('browse')}">
					<a href="#catalog-apps">${t('appsTitle')}</a><a href="#catalog-tools">${t('toolsTitle')}</a>
				</nav>
				<div class="directory-controls" data-directory-controls inert>
					<div class="directory-field">
						<label for="catalog-search" class="visually-hidden">${t('search')}</label>
						<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10.5" cy="10.5" r="5.75"/><path d="m15 15 4.5 4.5" stroke-linecap="round"/></svg>
						<input id="catalog-search" type="search" placeholder="${t('search')}" autocomplete="off">
					</div>
					<div class="directory-filters" role="group" aria-label="${t('filters')}">${pills}</div>
					<p class="directory-count" role="status" aria-atomic="true" data-one="${t('resultsOne')}" data-other="${t('resultsOther')}">${fill(total === 1 ? t('resultsOne') : t('resultsOther'), { count: new Intl.NumberFormat(locale).format(total) })}</p>
				</div>
			</div>
			<div class="directory-empty" hidden>
				<p>${t('noResults')}</p>
				<button type="button">${t('reset')}</button>
			</div>
			<section class="directory-section" id="catalog-apps" aria-labelledby="catalog-apps-title">
				<h2 id="catalog-apps-title">${t('appsTitle')}</h2>
				<ul class="app-grid" role="list">
${cards(false)}
				</ul>
			</section>
			<section class="directory-section directory-tools" id="catalog-tools" aria-labelledby="catalog-tools-title">
				<h2 id="catalog-tools-title">${t('toolsTitle')}</h2>
				<p>${t('toolsIntro')}</p>
				<ul class="tool-grid" role="list">
${cards(true)}
${toolList}
				</ul>
			</section>`
	const jsonLd = {
		'@context': 'https://schema.org',
		'@type': 'ItemList',
		name: copy.title,
		itemListElement: listed.map((app, i) => ({
			'@type': 'ListItem',
			position: i + 1,
			item: {
				'@type': 'SoftwareApplication',
				name: appName(app, locale),
				description: app.tagline[locale],
				url: appDestination(app, publisher, locale).href,
				applicationCategory: app.category[locale],
			},
		})),
	}
	return page({
		locale,
		locales: LOCALES,
		path: '/apps',
		title: `${copy.title} · Sylphx`,
		description: copy.description,
		body,
		publisher,
		jsonLd,
		directory: true,
	})
}

type AppPage = '' | 'privacy' | 'terms' | 'support'

function appNav(app: AppContent, locale: AppLocale, current: AppPage): string {
	const t = (s: Text) => s[locale]
	const base = localized(locale, `/apps/${app.slug}`)
	const link = (page: AppPage, label: string) =>
		`<a href="${base}${page ? `/${page}` : ''}"${page === current ? ' aria-current="page"' : ''}>${escapeHtml(label)}</a>`
	return `			<nav class="crumbs" aria-label="${escapeHtml(appName(app, locale))}">
				<a href="${localized(locale, '/apps')}">${t(UI.allApps)}</a>
				${link('', appName(app, locale))}
				${link('privacy', t(UI.privacyNav))}
				${link('terms', t(UI.termsNav))}
				${link('support', t(UI.support))}
			</nav>`
}

function img(slug: string, p: Picture, locale: AppLocale, eager = false): string {
	const loading = eager ? 'fetchpriority="high"' : 'loading="lazy"'
	return `<img src="${assetUrl(slug, p.src[locale])}" alt="${escapeHtml(p.alt[locale])}" width="${p.width}" height="${p.height}" ${loading} decoding="async">`
}

function section(s: Section, locale: AppLocale): string {
	const t = (x: Text) => escapeHtml(x[locale])
	const tag = s.style === 'steps' ? 'ol' : 'ul'
	const items = s.items.map((i) => `\t\t\t\t\t<li><h3>${t(i.title)}</h3><p>${t(i.body)}</p></li>`).join('\n')
	return `\t\t\t<section class="block">
				<h2>${t(s.heading)}</h2>
				${s.intro ? `<p class="lede">${t(s.intro)}</p>` : ''}
				<${tag} class="${s.style}">
${items}
				</${tag}>
			</section>`
}

export function appLanding(app: AppContent, locale: AppLocale, publisher: Publisher): string {
	const t = (s: Text) => s[locale]
	const e = (s: Text) => escapeHtml(s[locale])
	const rich = app.sections !== undefined
	const stores = app.external
		? [{ kind: 'web' as const, url: appDestination(app, publisher, locale).href }]
		: (app.availability?.stores ?? [])
	const get =
		stores.length > 0
			? `<p class="stores">${stores.map((s) => `<a class="button" href="${escapeHtml(s.url)}">${storeLabel(s.kind, locale)}</a>`).join(' ')}</p>`
			: `<p class="note"><span class="tag">${HUB[locale].comingSoon}</span> ${t(UI.notYetInStores)}</p>`
	const itemHeading = app.featuresHeading ? 'h3' : 'h2'
	const featureItems = (app.features ?? [])
		.map((f) => `\t\t\t\t<li><${itemHeading}>${e(f.title)}</${itemHeading}><p>${e(f.body)}</p></li>`)
		.join('\n')
	const features = app.featuresHeading
		? `\t\t\t<section class="block">
				<h2>${e(app.featuresHeading)}</h2>
				<ul class="features">
${featureItems}
				</ul>
			</section>`
		: `\t\t\t<ul class="features">
${featureItems}
			</ul>`
	const icon = app.icon
		? `<img class="app-icon" src="${assetUrl(app.slug, app.icon)}" alt="" width="88" height="88">`
		: ''
	const hasShots = (app.screenshots?.items.length ?? 0) > 0
	const lessonLink = hasShots
		? `<a class="button lesson-link" href="#lesson-preview">${t(UI.seeLesson)} <span aria-hidden="true">↓</span></a>`
		: ''
	const heroText = `<div class="hero-identity">${icon}<p class="eyebrow">${escapeHtml(app.category[locale])}</p></div>
				<h1>${escapeHtml(appName(app, locale))}</h1>
				<p class="lede">${escapeHtml(app.tagline[locale])}</p>
				${get}
				${lessonLink}`
	const hero = app.hero
		? `\t\t\t<section class="hero">
				<div>
				${heroText}
				</div>
				<figure class="shot">${img(app.slug, app.hero, locale, true)}</figure>
			</section>`
		: `\t\t\t${heroText}`
	const description = (app.description ?? []).map((p) => `<p>${e(p)}</p>`).join('\n\t\t\t')
	const plans = app.plans
		? `\t\t\t<section class="block">
				<h2>${e(app.plans.heading)}</h2>
				${app.plans.intro ? `<p class="lede">${e(app.plans.intro)}</p>` : ''}
				<ul class="plans">
${app.plans.tiers
	.map(
		(tier) => `\t\t\t\t\t<li>
						<h3>${e(tier.name)}</h3>
						${tier.price ? `<p class="price">${e(tier.price)}</p>` : ''}
						<ul class="list">${tier.items.map((i) => `<li>${e(i)}</li>`).join('')}</ul>
					</li>`,
	)
	.join('\n')}
				</ul>
				${app.plans.note ? `<p class="note">${e(app.plans.note)}</p>` : ''}
			</section>`
		: ''
	const shots =
		hasShots && app.screenshots
			? `\t\t\t<section class="block lesson-preview" aria-labelledby="lesson-preview">
				<h2 id="lesson-preview" tabindex="-1">${e(app.screenshots.heading)}</h2>
				<ul class="gallery">
${app.screenshots.items.map((p) => `\t\t\t\t\t<li>${img(app.slug, p, locale)}</li>`).join('\n')}
				</ul>
			</section>`
			: ''
	const base = localized(locale, `/apps/${app.slug}`)
	const faq =
		rich && app.support
			? `\t\t\t<section class="block">
				<h2>${t(UI.faq)}</h2>
${app.support.faq.map((f) => `\t\t\t\t<details><summary>${e(f.q)}</summary><p>${e(f.a)}</p></details>`).join('\n')}
				<p class="links"><a href="${base}/support">${t(UI.support)}</a> <a href="${base}/privacy">${t(UI.privacy)}</a> <a href="${base}/terms">${t(UI.terms)}</a></p>
			</section>`
			: ''
	const body = [
		appNav(app, locale, ''),
		hero,
		shots,
		description ? `\t\t\t<div class="intro">\n\t\t\t${description}\n\t\t\t</div>` : '',
		...(app.sections ?? []).map((s) => section(s, locale)),
		features,
		plans,
		faq,
	]
		.filter(Boolean)
		.join('\n')
	return page({
		locale,
		locales: APP_LOCALES,
		path: `/apps/${app.slug}`,
		title: `${appName(app, locale)} · Sylphx`,
		description: app.tagline[locale],
		body,
		publisher,
		themeSheet: themeSheetUrl(app),
		wide: rich,
		image: app.hero ? assetUrl(app.slug, app.hero.src[locale]) : undefined,
	})
}

interface LegalSection {
	id: string
	heading: string
	body: string
}

function legalSections(sections: LegalSection[], locale: AppLocale): string {
	return `<nav class="doc-toc" aria-labelledby="doc-toc-heading">
				<h2 id="doc-toc-heading">${UI.onThisPage[locale]}</h2>
				<ul>${sections.map(({ id, heading }) => `<li><a href="#${id}">${heading}</a></li>`).join('')}</ul>
			</nav>
${sections
	.map(
		({ id, heading, body }) => `<h2 id="${id}" tabindex="-1">${heading}</h2>
${body}`,
	)
	.join('\n')}`
}

function productPolicyLink(href: string, label: string): string {
	return `<p><a class="button" href="${escapeHtml(href)}">${escapeHtml(label)} <span aria-hidden="true">↗</span></a></p>`
}

function contactAction(publisher: Publisher, locale: AppLocale): string {
	const email = escapeHtml(publisher.contactEmail)
	return `<p><a class="button contact-action" href="mailto:${email}">${UI.emailUs[locale]} <span aria-hidden="true">↗</span></a></p>`
}

const colon = (locale: AppLocale) => (locale === 'zh-Hant' ? '：' : ': ')

export function appPrivacy(app: AppContent, locale: AppLocale, publisher: Publisher): string {
	const t = (s: Text) => s[locale]
	const privacy = app.privacy
	if (!privacy) throw new Error(`${app.slug}: no privacy content`)
	const who = fill(t(UI.whoWeAreBody), {
		app: escapeHtml(appName(app, locale)),
		legal: escapeHtml(publisher.legalName),
		jurisdiction: escapeHtml(t(publisher.jurisdiction)),
		number: escapeHtml(publisher.companyNumber),
		office: escapeHtml(publisher.registeredOffice),
	})
	const sections = [
		{ id: 'publisher', heading: t(UI.whoWeAre), body: `<p>${who}</p>` },
		...privacy.sections.map((s, i) => ({
			id: `data-${i + 1}`,
			heading: escapeHtml(t(s.heading)),
			body: s.body.map((p) => `<p>${escapeHtml(t(p))}</p>`).join('\n'),
		})),
		{ id: 'your-rights', heading: t(UI.yourRights), body: `<p>${t(UI.yourRightsBody)}</p>` },
		{ id: 'right-to-object', heading: t(UI.rightToObject), body: `<p>${t(UI.rightToObjectBody)}</p>` },
		{ id: 'changes', heading: t(UI.changes), body: `<p>${t(UI.changesBody)}</p>` },
		{
			id: 'contact',
			heading: t(UI.contact),
			body: `<p>${fill(t(UI.contactBody), { email: escapeHtml(publisher.contactEmail) })}</p>${contactAction(publisher, locale)}`,
		},
	]
	const body = `${appNav(app, locale, 'privacy')}
			<h1>${escapeHtml(appName(app, locale))}${colon(locale)}${t(UI.privacy)}</h1>
			<p class="note">${t(UI.lastUpdated)}${colon(locale)}<time datetime="${privacy.updated}">${privacy.updated}</time></p>
			<p class="lede">${escapeHtml(t(privacy.summary))}</p>
${app.publisherPages ? productPolicyLink(app.publisherPages.privacy[locale], t(UI.privacyNav)) : ''}
${legalSections(sections, locale)}`
	return page({
		locale,
		locales: APP_LOCALES,
		path: `/apps/${app.slug}/privacy`,
		title: `${t(UI.privacy)} · ${appName(app, locale)}`,
		description: t(privacy.summary),
		body,
		publisher,
		themeSheet: themeSheetUrl(app),
	})
}

export function appTerms(app: AppContent, locale: AppLocale, publisher: Publisher): string {
	const t = (s: Text) => s[locale]
	if (app.publisherPages) {
		const name = appName(app, locale)
		const heading = `${name}${colon(locale)}${t(UI.terms)}`
		const body = `${appNav(app, locale, 'terms')}
			<h1>${escapeHtml(heading)}</h1>
			${productPolicyLink(app.publisherPages.terms[locale], t(UI.termsNav))}`
		return page({
			locale,
			locales: APP_LOCALES,
			path: `/apps/${app.slug}/terms`,
			title: heading,
			description: heading,
			body,
			publisher,
		})
	}
	const values = {
		app: escapeHtml(appName(app, locale)),
		legal: escapeHtml(publisher.legalName),
		number: escapeHtml(publisher.companyNumber),
		office: escapeHtml(publisher.registeredOffice),
		email: escapeHtml(publisher.contactEmail),
	}
	const text = (s: Text) => fill(escapeHtml(t(s)), values)
	const key = KEY_TERMS.map((k) => `<li>${text(k)}</li>`).join('\n')
	const sections = [
		{ id: 'key-terms', heading: t(UI.keyTerms), body: `<p>${t(UI.termsIntro)}</p><ul>${key}</ul>` },
		...TERMS_SECTIONS.map((s, n) => ({
			id: `term-${n + 1}`,
			heading: `${n + 1}. ${text(s.heading)}`,
			body: s.body
				.map((p) => `<p>${text(p)}</p>${t(p).includes('{email}') ? contactAction(publisher, locale) : ''}`)
				.join('\n'),
		})),
	]
	const body = `${appNav(app, locale, 'terms')}
			<h1>${escapeHtml(appName(app, locale))}${colon(locale)}${t(UI.terms)}</h1>
			<p class="note">${t(UI.lastUpdated)}${colon(locale)}<time datetime="${TERMS_UPDATED}">${TERMS_UPDATED}</time></p>
${legalSections(sections, locale)}`
	return page({
		locale,
		locales: APP_LOCALES,
		path: `/apps/${app.slug}/terms`,
		title: `${t(UI.terms)} · ${appName(app, locale)}`,
		description: fill(t(KEY_TERMS[0] as Text), { app: appName(app, locale) }),
		body,
		publisher,
		themeSheet: themeSheetUrl(app),
	})
}

export function appSupport(app: AppContent, locale: AppLocale, publisher: Publisher): string {
	const t = (s: Text) => s[locale]
	const support = app.support
	if (!support) throw new Error(`${app.slug}: no support content`)
	const faq = support.faq
		.map((f) => `\t\t\t<h3>${escapeHtml(t(f.q))}</h3>\n\t\t\t<p>${escapeHtml(t(f.a))}</p>`)
		.join('\n')
	const body = `${appNav(app, locale, 'support')}
			<h1>${escapeHtml(appName(app, locale))}${colon(locale)}${t(UI.support)}</h1>
			<p class="lede">${t(UI.supportIntro)}</p>
			<p><a class="button" href="mailto:${support.email}?subject=${encodeURIComponent(app.name.en)}">${t(UI.contactUs)}${colon(locale)}${support.email}</a></p>
			<h2>${t(UI.faq)}</h2>
${faq}`
	return page({
		locale,
		locales: APP_LOCALES,
		path: `/apps/${app.slug}/support`,
		title: `${t(UI.support)} · ${appName(app, locale)}`,
		description: t(UI.supportIntro),
		body,
		publisher,
		themeSheet: themeSheetUrl(app),
	})
}

export function notFound(publisher: Publisher): string {
	const body = `\t\t\t<h1>${UI.notFound.en}</h1>
			<p class="lede" lang="en">${UI.notFoundBody.en} <a href="/apps">/apps</a></p>`
	return page({
		locale: 'en',
		locales: LOCALES,
		path: '/apps',
		title: `${UI.notFound.en} · Sylphx`,
		description: UI.notFoundBody.en,
		body,
		publisher,
		noindex: true,
	})
}

/** Apple universal links, covering each app's own pages. */
export function appleAppSiteAssociation(apps: AppContent[]): string {
	const details = apps.flatMap((app) => {
		const apple = app.deepLinks?.apple
		if (!apple) return []
		const paths = apple.paths ?? [`/apps/${app.slug}/*`]
		return [{ appIDs: apple.appIds, components: paths.map((p) => ({ '/': p })) }]
	})
	return `${JSON.stringify({ applinks: { details } }, null, 2)}\n`
}

/** Android App Links: one statement per app that declares a package. */
export function assetLinks(apps: AppContent[]): string {
	const statements = apps.flatMap((app) => {
		const android = app.deepLinks?.android
		if (!android) return []
		return [
			{
				relation: ['delegate_permission/common.handle_all_urls'],
				target: {
					namespace: 'android_app',
					package_name: android.packageName,
					sha256_cert_fingerprints: android.sha256CertFingerprints,
				},
			},
		]
	})
	return `${JSON.stringify(statements, null, 2)}\n`
}
