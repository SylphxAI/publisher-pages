/**
 * Page rendering entry point: re-exports shared primitives, directory pages,
 * per-app pages, and universal-link manifests.
 */

import { APP_GROUPS, type AppContent, type Publisher, type Tool } from './content'
import { HUB } from './hub-strings'
import { LOCALES, type Locale } from './locales'
import { appLanding, appPrivacy, appSupport, appTerms } from './render-app'
import {
	ASSET_PREFIX,
	appDestination,
	appName,
	assetUrl,
	escapeHtml,
	fill,
	localized,
	page,
	themeCss,
	themeSheetUrl,
} from './render-core'
import { UI } from './strings'

export {
	ASSET_PREFIX,
	appLanding,
	appPrivacy,
	appSupport,
	appTerms,
	assetUrl,
	escapeHtml,
	localized,
	page,
	themeCss,
	themeSheetUrl,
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

export function appsIndex(
	apps: AppContent[],
	tools: Tool[],
	locale: Locale,
	publisher: Publisher,
	notice?: string,
): string {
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
						: catalog.platforms.map((key) => (key === 'macos' ? 'macOS' : t(key))).join(' · ')
				return `			<li data-group="${catalog.group}">
				<a class="app-card" href="${escapeHtml(href)}" aria-labelledby="${id}" aria-describedby="${id}-summary ${id}-platform${englishOnly ? ` ${id}-language` : ''}"${(locale !== 'en' && app.external) || englishOnly ? ` hreflang="${handoffLanguage}"` : ''}>
					<img class="app-mark" src="${assetUrl(app.slug, app.icon)}" alt="" width="48" height="48" decoding="async">
					<span class="card-arrow" aria-hidden="true">${app.external ? '↗' : '→'}</span>
					<div class="app-card-copy">
						<h3 id="${id}">${escapeHtml(appName(app, locale))}</h3>
						<div class="app-card-meta"><span class="app-category">${escapeHtml(app.category[locale])}</span><span class="tag" id="${id}-platform">${platform}</span>${englishOnly ? `<span class="site-language" id="${id}-language">${t('englishSite')}</span>` : ''}</div>
					</div>
					<p id="${id}-summary">${escapeHtml(app.tagline[locale])}</p>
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
	const body = `			<header class="directory-heading">
				<h1>${t('title')}</h1>
				<p class="lede">${t('intro')}</p>${notice ? `<p>${escapeHtml(notice)}</p>` : ''}
			</header>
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
