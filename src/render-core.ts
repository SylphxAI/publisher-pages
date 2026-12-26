/**
 * Page rendering: plain HTML strings, one optional catalog script, no inline
 * script or style (the CSP in `server/rodata_x86_64.s` allows neither). Every URL the
 * pages use sits under a path the site is mounted at on sylphx.com
 * (`/apps` and the two app-link files), so the pages work
 * behind the path mount without any platform route of their own.
 */

import { BRAND_SHEETS, iconLinks, LOCKUP, LOCKUP_HEIGHT, LOCKUP_WIDTH } from './brand'
import { type AppContent, PALETTE_KEYS, type Palette, type PaletteKey, type Publisher } from './content'
import { HUB } from './hub-strings'
import {
	APP_LOCALES,
	type AppLocale,
	ENGLISH_LANGUAGE_NAMES,
	LANGUAGE_NAMES,
	type Locale,
	localeSegment,
} from './locales'
import { UI } from './strings'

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

export function fill(template: string, values: Record<string, string>): string {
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
	appLanding?: boolean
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
 * `server/rodata_x86_64.s` needs no `'unsafe-inline'`.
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
	appLanding,
	image,
	jsonLd,
}: PageInput): string {
	const pageSheet = directory ? 'directory.css' : appLanding ? 'landing.css' : undefined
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
		<link rel="stylesheet" href="${ASSET_PREFIX}/site.css">${pageSheet ? `\n\t\t<link rel="stylesheet" href="${ASSET_PREFIX}/${pageSheet}">` : ''}${themeSheet ? `\n\t\t<link rel="stylesheet" href="${themeSheet}">` : ''}${jsonLd ? `\n\t\t<script type="application/ld+json">${JSON.stringify(jsonLd).replaceAll('<', '\\u003c')}</script>` : ''}${directory || appLanding ? `\n\t\t<script src="${ASSET_PREFIX}/${directory ? 'catalog' : 'catalog-back'}.js" defer></script>` : ''}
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
			<nav><a href="${localized(locale, '/apps')}">${copy.title}</a> <a href="${localized(locale, '/apps')}#catalog-tools">${copy.openSource}</a> <a href="https://partners.sylphx.com/apply" hreflang="en">${copy.apply}</a>${legalLinks} <a href="mailto:${publisher.contactEmail}">${publisher.contactEmail}</a></nav>
			<p>${footer}</p>
		</footer>
	</body>
</html>
`
}

export function storeLabel(kind: 'app-store' | 'google-play' | 'web', locale: AppLocale): string {
	const labels = { 'app-store': UI.appStore, 'google-play': UI.googlePlay, web: UI.web }
	return labels[kind][locale]
}

export const appName = (app: AppContent, locale: Locale) => app.name[locale] ?? app.name.en

/** Link to an existing localized destination or explicitly hand off to English. */
export function appDestination(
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
