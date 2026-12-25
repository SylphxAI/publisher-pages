import type { AppContent, Picture, Publisher, Section, Text } from './content'
import { HUB } from './hub-strings'
import { APP_LOCALES, type AppLocale } from './locales'
import {
	appDestination,
	appName,
	assetUrl,
	escapeHtml,
	fill,
	localized,
	page,
	storeLabel,
	themeSheetUrl,
} from './render-core'
import { UI } from './strings'
import { KEY_TERMS, TERMS_SECTIONS, TERMS_UPDATED } from './terms'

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
		appLanding: true,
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
