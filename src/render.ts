/**
 * Page rendering: plain HTML strings, no client JavaScript and no inline
 * script or style (the CSP in nginx.conf allows neither). Every URL the
 * pages use sits under a path the site is mounted at on sylphx.com
 * (`/apps` and the two app-link files), so the pages work
 * behind the path mount without any platform route of their own.
 */

import { BRAND_SHEETS, iconLinks, LOCKUP, LOCKUP_HEIGHT, LOCKUP_WIDTH } from './brand'
import {
	type AppContent,
	LOCALES,
	type Locale,
	PALETTE_KEYS,
	type Palette,
	type PaletteKey,
	type Picture,
	type Publisher,
	type Section,
	type Text,
	type Tool,
} from './content'
import { UI } from './strings'
import { KEY_TERMS, TERMS_SECTIONS, TERMS_UPDATED } from './terms'

export const ASSET_PREFIX = '/apps/_assets'

/**
 * Cloudflare, in front of sylphx.com, rewrites every email address it finds
 * into a link that only a script it injects can decode. The CSP in nginx.conf
 * blocks that script, so readers would see "[email protected]" instead of the
 * address. These markers are Cloudflare's documented opt-out; every page's body
 * sits between them, so each address is served exactly as written.
 */
export const EMAIL_OFF = '<!--email_off-->'
export const EMAIL_ON = '<!--/email_off-->'
/** Each language's segment, placed after the mounted prefix: `/apps/zh-hant/…`. */
export const LOCALE_SEGMENT: Record<Locale, string> = { en: '', 'zh-Hant': 'zh-hant' }
const LOCALE_NAME: Record<Locale, string> = { en: 'English', 'zh-Hant': '繁體中文' }

/** The served path of an English path in `locale`. */
export function localized(locale: Locale, path: string): string {
	const segment = LOCALE_SEGMENT[locale]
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
	path,
	title,
	description,
	body,
	publisher,
	noindex,
	themeSheet,
	wide,
	image,
	jsonLd,
}: PageInput): string {
	const t = (s: Text) => s[locale]
	const canonical = `${publisher.site}${localized(locale, path)}`
	const alternates = LOCALES.map(
		(l) => `<link rel="alternate" hreflang="${l}" href="${publisher.site}${localized(l, path)}">`,
	).join('\n\t\t')
	const switcher = LOCALES.filter((l) => l !== locale)
		.map((l) => `<a href="${localized(l, path)}" hreflang="${l}" lang="${l}">${LOCALE_NAME[l]}</a>`)
		.join(' ')
	const footer = fill(t(UI.footerLine), {
		year: '2026',
		legal: escapeHtml(publisher.legalName),
		jurisdiction: escapeHtml(t(publisher.jurisdiction)),
		number: escapeHtml(publisher.companyNumber),
		office: escapeHtml(publisher.registeredOffice),
	})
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
		<link rel="stylesheet" href="${ASSET_PREFIX}/site.css">${themeSheet ? `\n\t\t<link rel="stylesheet" href="${themeSheet}">` : ''}${jsonLd ? `\n\t\t<script type="application/ld+json">${JSON.stringify(jsonLd).replaceAll('<', '\\u003c')}</script>` : ''}
	</head>
	<body>
		${EMAIL_OFF}
		<a class="skip" href="#main">${t(UI.skip)}</a>
		<header class="bar">
			<a class="brand" href="${locale === 'zh-Hant' ? `${publisher.site}/zh-hant-hk` : '/'}">
				<picture>
					<source srcset="${LOCKUP.dark}" media="(prefers-color-scheme: dark)">
					<img src="${LOCKUP.light}" alt="Sylphx" width="${LOCKUP_WIDTH}" height="${LOCKUP_HEIGHT}">
				</picture>
			</a>
			<nav aria-label="${t(UI.language)}">${switcher}</nav>
		</header>
		<main id="main"${wide ? ' class="wide"' : ''}>
${body}
		</main>
		<footer class="foot">
			<nav><a href="${localized(locale, '/apps')}">${t(UI.appsTitle)}</a> <a href="https://sylphx.com/open-source">${t(UI.openSourceTitle)}</a> <a href="mailto:${publisher.contactEmail}">${publisher.contactEmail}</a></nav>
			<p>${footer}</p>
		</footer>
		${EMAIL_ON}
	</body>
</html>
`
}

function storeLabel(kind: 'app-store' | 'google-play' | 'web', locale: Locale): string {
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

/** Where an app lives: its own site, or its page here. */
function appUrl(app: AppContent, publisher: Publisher, locale: Locale = 'en'): string {
	if (app.external) return (locale === 'zh-Hant' && app.externalZhHant) || app.external
	return `${publisher.site}${localized(locale, `/apps/${app.slug}`)}`
}

/** `/apps/index.json`: the machine-readable hub, read by sylphx.com's home page. */
export function appsIndexJson(apps: AppContent[], publisher: Publisher): string {
	const entries = runsOnSylphx(apps).map((app) => ({
		slug: app.slug,
		name: app.name.en,
		url: appUrl(app, publisher),
		summary: app.tagline.en,
		services: app.services,
	}))
	return `${JSON.stringify(entries, null, '\t')}\n`
}

export function appsIndex(apps: AppContent[], tools: Tool[], locale: Locale, publisher: Publisher): string {
	const t = (s: Text) => s[locale]
	const listed = hubApps(apps)
	const cards = listed
		.map((app) => {
			const href = app.external ? appUrl(app, publisher, locale) : localized(locale, `/apps/${app.slug}`)
			const handoffLanguage =
				locale === 'zh-Hant' && app.external ? (app.externalZhHant ? locale : 'en') : null
			const englishOnly = handoffLanguage === 'en'
			const id = `app-${app.slug}`
			const status = app.services?.length
				? `<small class="app-services">${fill(t(UI.runsOn), { services: escapeHtml(app.services.join(', ')) })}</small>`
				: `<span class="tag">${t(app.availability?.status === 'available' ? UI.available : UI.comingSoon)}</span>`
			const mark = app.icon
				? `<img class="app-mark" src="${assetUrl(app.slug, app.icon)}" alt="" width="44" height="44">`
				: ''
			return `			<li>
				<a class="app-card" href="${escapeHtml(href)}" aria-labelledby="${id}" aria-describedby="${id}-summary${englishOnly ? ` ${id}-language` : ''}"${handoffLanguage ? ` hreflang="${handoffLanguage}"` : ''}>
					<span class="app-card-top">${mark}<span class="app-card-arrow" aria-hidden="true">${app.external ? '↗' : '→'}</span></span>
					<h2 id="${id}">${escapeHtml(t(app.name))}</h2>
					<p id="${id}-summary">${escapeHtml(t(app.tagline))}</p>
					<div class="app-card-meta">${status}${englishOnly ? `<span class="site-language" id="${id}-language">${t(UI.englishSite)}</span>` : ''}</div>
				</a>
			</li>`
		})
		.join('\n')
	const toolList = tools
		.map(
			(tool) =>
				`\t\t\t\t\t<li><a href="${escapeHtml(tool.url)}">${escapeHtml(tool.name)}</a> — ${escapeHtml(t(tool.summary))}</li>`,
		)
		.join('\n')
	const body = `\t\t\t<div class="hub-intro">
				<h1>${t(UI.appsTitle)}</h1>
				<p class="lede">${t(UI.appsIntro)}</p>
			</div>
			<ul class="app-grid">
${cards}
			</ul>
			<section class="block also-from">
				<h2>${t(UI.alsoFromTitle)}</h2>
				<p class="lede">${t(UI.alsoFromIntro)}</p>
				<ul class="list">
${toolList}
				</ul>
			</section>`
	const jsonLd = {
		'@context': 'https://schema.org',
		'@type': 'ItemList',
		name: t(UI.appsTitle),
		itemListElement: listed.map((app, i) => ({
			'@type': 'ListItem',
			position: i + 1,
			item: {
				'@type': 'SoftwareApplication',
				name: t(app.name),
				description: t(app.tagline),
				url: appUrl(app, publisher, locale),
				applicationCategory: t(app.category),
			},
		})),
	}
	return page({
		locale,
		path: '/apps',
		title: `${t(UI.appsTitle)} · Sylphx`,
		description: t(UI.appsDescription),
		body,
		publisher,
		jsonLd,
		wide: true,
	})
}

type AppPage = '' | 'privacy' | 'terms' | 'support'

function appNav(app: AppContent, locale: Locale, current: AppPage): string {
	const t = (s: Text) => s[locale]
	const base = localized(locale, `/apps/${app.slug}`)
	const link = (page: AppPage, label: string) =>
		`<a href="${base}${page ? `/${page}` : ''}"${page === current ? ' aria-current="page"' : ''}>${escapeHtml(label)}</a>`
	return `			<nav class="crumbs" aria-label="${escapeHtml(t(app.name))}">
				<a href="${localized(locale, '/apps')}">${t(UI.allApps)}</a>
				${link('', t(app.name))}
				${link('privacy', t(UI.privacyNav))}
				${link('terms', t(UI.termsNav))}
				${link('support', t(UI.support))}
			</nav>`
}

function img(slug: string, p: Picture, locale: Locale, eager = false): string {
	const loading = eager ? 'fetchpriority="high"' : 'loading="lazy"'
	return `<img src="${assetUrl(slug, p.src[locale])}" alt="${escapeHtml(p.alt[locale])}" width="${p.width}" height="${p.height}" ${loading} decoding="async">`
}

function section(s: Section, locale: Locale): string {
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

export function appLanding(app: AppContent, locale: Locale, publisher: Publisher): string {
	const t = (s: Text) => s[locale]
	const e = (s: Text) => escapeHtml(s[locale])
	const rich = app.sections !== undefined
	const stores = app.external
		? [{ kind: 'web' as const, url: appUrl(app, publisher, locale) }]
		: (app.availability?.stores ?? [])
	const get =
		stores.length > 0
			? `<p class="stores">${stores.map((s) => `<a class="button" href="${escapeHtml(s.url)}">${storeLabel(s.kind, locale)}</a>`).join(' ')}</p>`
			: `<p class="note"><span class="tag">${t(UI.comingSoon)}</span> ${t(UI.notYetInStores)}</p>`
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
	const heroText = `<div class="hero-identity">${icon}<p class="eyebrow">${e(app.category)}</p></div>
				<h1>${e(app.name)}</h1>
				<p class="lede">${e(app.tagline)}</p>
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
		path: `/apps/${app.slug}`,
		title: `${t(app.name)} · Sylphx`,
		description: t(app.tagline),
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

function legalSections(sections: LegalSection[], locale: Locale): string {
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

function contactAction(publisher: Publisher, locale: Locale): string {
	const email = escapeHtml(publisher.contactEmail)
	return `<p><a class="button contact-action" href="mailto:${email}">${UI.emailUs[locale]} <span aria-hidden="true">↗</span></a></p>`
}

const colon = (locale: Locale) => (locale === 'zh-Hant' ? '：' : ': ')

export function appPrivacy(app: AppContent, locale: Locale, publisher: Publisher): string {
	const t = (s: Text) => s[locale]
	const privacy = app.privacy
	if (!privacy) throw new Error(`${app.slug}: no privacy content`)
	const who = fill(t(UI.whoWeAreBody), {
		app: escapeHtml(t(app.name)),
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
			<h1>${escapeHtml(t(app.name))}${colon(locale)}${t(UI.privacy)}</h1>
			<p class="note">${t(UI.lastUpdated)}${colon(locale)}<time datetime="${privacy.updated}">${privacy.updated}</time></p>
			<p class="lede">${escapeHtml(t(privacy.summary))}</p>
${app.publisherPages ? productPolicyLink(app.publisherPages.privacy[locale], t(UI.privacyNav)) : ''}
${legalSections(sections, locale)}`
	return page({
		locale,
		path: `/apps/${app.slug}/privacy`,
		title: `${t(UI.privacy)} · ${t(app.name)}`,
		description: t(privacy.summary),
		body,
		publisher,
		themeSheet: themeSheetUrl(app),
	})
}

export function appTerms(app: AppContent, locale: Locale, publisher: Publisher): string {
	const t = (s: Text) => s[locale]
	if (app.publisherPages) {
		const name = t(app.name)
		const heading = `${name}${colon(locale)}${t(UI.terms)}`
		const body = `${appNav(app, locale, 'terms')}
			<h1>${escapeHtml(heading)}</h1>
			${productPolicyLink(app.publisherPages.terms[locale], t(UI.termsNav))}`
		return page({
			locale,
			path: `/apps/${app.slug}/terms`,
			title: heading,
			description: heading,
			body,
			publisher,
		})
	}
	const values = {
		app: escapeHtml(t(app.name)),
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
			<h1>${escapeHtml(t(app.name))}${colon(locale)}${t(UI.terms)}</h1>
			<p class="note">${t(UI.lastUpdated)}${colon(locale)}<time datetime="${TERMS_UPDATED}">${TERMS_UPDATED}</time></p>
${legalSections(sections, locale)}`
	return page({
		locale,
		path: `/apps/${app.slug}/terms`,
		title: `${t(UI.terms)} · ${t(app.name)}`,
		description: fill(t(KEY_TERMS[0] as Text), { app: t(app.name) }),
		body,
		publisher,
		themeSheet: themeSheetUrl(app),
	})
}

export function appSupport(app: AppContent, locale: Locale, publisher: Publisher): string {
	const t = (s: Text) => s[locale]
	const support = app.support
	if (!support) throw new Error(`${app.slug}: no support content`)
	const faq = support.faq
		.map((f) => `\t\t\t<h3>${escapeHtml(t(f.q))}</h3>\n\t\t\t<p>${escapeHtml(t(f.a))}</p>`)
		.join('\n')
	const body = `${appNav(app, locale, 'support')}
			<h1>${escapeHtml(t(app.name))}${colon(locale)}${t(UI.support)}</h1>
			<p class="lede">${t(UI.supportIntro)}</p>
			<p><a class="button" href="mailto:${support.email}?subject=${encodeURIComponent(app.name.en)}">${t(UI.contactUs)}${colon(locale)}${support.email}</a></p>
			<h2>${t(UI.faq)}</h2>
${faq}`
	return page({
		locale,
		path: `/apps/${app.slug}/support`,
		title: `${t(UI.support)} · ${t(app.name)}`,
		description: t(UI.supportIntro),
		body,
		publisher,
		themeSheet: themeSheetUrl(app),
	})
}

export function notFound(publisher: Publisher): string {
	const body = `\t\t\t<h1>${UI.notFound.en}</h1>
			<p class="lede" lang="en">${UI.notFoundBody.en} <a href="/apps">/apps</a></p>
			<p class="lede" lang="zh-Hant">${UI.notFoundBody['zh-Hant']} <a href="/apps/zh-hant">/apps/zh-hant</a></p>`
	return page({
		locale: 'en',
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
