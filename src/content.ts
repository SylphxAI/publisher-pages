/**
 * Content model and validation. Every page is generated from the JSON under
 * `content/`; a missing translation or a malformed field fails the build.
 */

import {
	APP_LOCALES,
	type AppLocale,
	LOCALES,
	type Locale,
	type LocalizedText,
	localeSegment,
} from './locales'

/** Copy for full standalone app pages. */
export type Text = Record<AppLocale, string>

/** Platform services an app may name as what it runs on. */
export const PLATFORM_SERVICES = [
	'Hosting',
	'Data',
	'AI',
	'Auth',
	'Workflows',
	'Money',
	'Events',
	'Notify',
] as const
export type PlatformService = (typeof PLATFORM_SERVICES)[number]

export const APP_GROUPS = ['aiVoice', 'productivityMedia', 'gamesLearning', 'openSource'] as const
const CATALOG_PLATFORMS = ['web', 'webDemo', 'webStudio', 'macos', 'iphoneBeta'] as const
type CatalogPlatform = (typeof CATALOG_PLATFORMS)[number]

/** An open-source tool listed on the apps hub. */
export interface Tool {
	name: string
	url: string
	summary: LocalizedText
}

export interface Publisher {
	legalName: string
	companyNumber: string
	registeredOffice: string
	jurisdiction: LocalizedText
	contactEmail: string
	site: string
}

export interface StoreLink {
	kind: 'app-store' | 'google-play' | 'web'
	url: string
}

/** Colour tokens an app page may set; each maps to a CSS custom property of the shared sheet. */
export const PALETTE_KEYS = [
	'bg',
	'fg',
	'muted',
	'line',
	'card',
	'accent',
	'accentFg',
	'tag',
	'highlight',
] as const
export type PaletteKey = (typeof PALETTE_KEYS)[number]
export type Palette = Record<PaletteKey, string>

/** An image file shipped in `content/apps/{slug}/`, per language. */
export interface Picture {
	src: Text
	alt: Text
	width: number
	height: number
}

export interface Section {
	heading: Text
	intro?: Text
	/** `steps`: numbered sequence; `cards`: a grid of cards; `list`: a checked list. */
	style: 'steps' | 'cards' | 'list'
	items: Array<{ title: Text; body: Text }>
}

export interface PlanTier {
	name: Text
	/** Price as the app states it, with its source in the app repository. */
	price?: Text
	items: Text[]
}

export interface AppContent {
	slug: string
	name: { en: string } & Partial<LocalizedText>
	category: LocalizedText
	tagline: LocalizedText
	/** Public directory classification and verified access modes, separate from the machine catalog. */
	catalog?: { group: (typeof APP_GROUPS)[number]; platforms: CatalogPlatform[] }
	/** An app with its own site: the index links there. */
	external?: string
	/** Verified localized landings on the product site, when published. */
	externalLocales?: Partial<Record<Exclude<Locale, 'en'>, string>>
	/** Also build local publisher pages, retaining the product’s authoritative policies. */
	publisherPages?: { privacy: Text; terms: Text }
	/**
	 * Sylphx platform services the app runs on, proven by its repository's
	 * `sylphx.toml`. Apps with services and without a coming-soon status appear in `/apps/index.json`.
	 */
	services?: PlatformService[]
	description?: Text[]
	features?: Array<{ title: Text; body: Text }>
	/** Optional look: the app's own colours for light and dark, and its icon. */
	theme?: { light: Palette; dark: Palette }
	/** App icon file in `content/apps/{slug}/`, shown square with rounded corners. */
	icon?: string
	/** One picture beside the hero, such as a phone screenshot. */
	hero?: Picture
	/** Page sections between the hero and the features, in order. */
	sections?: Section[]
	/** What is free and what a subscription adds. */
	plans?: { heading: Text; intro?: Text; tiers: PlanTier[]; note?: Text }
	screenshots?: { heading: Text; items: Picture[] }
	/** Heading for the features grid when a page has sections. */
	featuresHeading?: Text
	availability?: { status: 'coming-soon' | 'available'; stores: StoreLink[] }
	support?: { email: string; faq: Array<{ q: Text; a: Text }> }
	privacy?: { updated: string; summary: Text; sections: Array<{ heading: Text; body: Text[] }> }
	deepLinks?: {
		apple?: { appIds: string[]; paths?: string[] }
		android?: { packageName: string; sha256CertFingerprints: string[] }
	}
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
/** Path segments under `/apps` that are not apps: language twins and assets. */
const RESERVED_SLUGS = new Set([...LOCALES.map(localeSegment), '_assets'])
const DATE = /^\d{4}-\d{2}-\d{2}$/
const EMAIL = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/
const APPLE_APP_ID = /^[A-Z0-9]{10}\.[A-Za-z0-9.-]+$/
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
/** Asset file names: plain, lower-case, one of the image types the site serves. */
export const ASSET_FILE = /^[a-z0-9][a-z0-9._-]*\.(?:svg|png|webp|avif|jpg)$/
const SHA256_FINGERPRINT = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/

export class ContentError extends Error {}

function fail(where: string, message: string): never {
	throw new ContentError(`${where}: ${message}`)
}

function translated<L extends Locale>(
	value: unknown,
	where: string,
	locales: readonly L[],
): Record<L, string> {
	if (typeof value !== 'object' || value === null) fail(where, 'expected a translated string')
	for (const locale of locales) {
		const s = (value as Record<string, unknown>)[locale]
		if (typeof s !== 'string' || s.trim() === '') fail(where, `missing ${locale} text`)
	}
	return value as Record<L, string>
}

const text = (value: unknown, where: string) => translated(value, where, APP_LOCALES)
const hubText = (value: unknown, where: string) => translated(value, where, LOCALES)

function url(value: unknown, where: string): string {
	if (typeof value !== 'string') fail(where, 'expected a URL')
	if (value.startsWith('/')) return value
	let parsed: URL
	try {
		parsed = new URL(value)
	} catch {
		fail(where, `not a URL: ${value}`)
	}
	if (parsed.protocol !== 'https:') fail(where, `not https: ${value}`)
	return value
}

export function validateTool(value: unknown, where: string): Tool {
	const tool = value as Partial<Tool> | null
	if (typeof tool?.name !== 'string' || tool.name.trim() === '') fail(where, 'expected a tool name')
	const link = url(tool.url, `${where}.url`)
	if (!link.startsWith('https://')) fail(where, 'expected an https:// tool link')
	return { name: tool.name, url: link, summary: hubText(tool.summary, `${where}.summary`) }
}

function email(value: unknown, where: string): string {
	if (typeof value !== 'string' || !EMAIL.test(value)) fail(where, 'expected an email address')
	return value
}

function list<T>(value: unknown, where: string, each: (item: unknown, at: string) => T): T[] {
	if (!Array.isArray(value)) fail(where, 'expected a list')
	return value.map((item, i) => each(item, `${where}[${i}]`))
}

function asset(value: unknown, where: string): string {
	if (typeof value !== 'string' || !ASSET_FILE.test(value)) fail(where, 'expected an asset file name')
	return value
}

function picture(value: unknown, where: string): Picture {
	const p = value as Picture
	const src = text(p?.src, `${where}.src`)
	for (const locale of APP_LOCALES) asset(src[locale], `${where}.src.${locale}`)
	text(p.alt, `${where}.alt`)
	for (const key of ['width', 'height'] as const) {
		if (!Number.isInteger(p[key]) || p[key] <= 0) fail(where, `${key} must be a positive integer`)
	}
	return p
}

/** Every asset file an app page references, so the build can check and copy them. */
export function appAssets(app: AppContent): string[] {
	const files = new Set<string>()
	if (app.icon) files.add(app.icon)
	for (const p of [app.hero, ...(app.screenshots?.items ?? [])]) {
		if (!p) continue
		for (const locale of APP_LOCALES) files.add(p.src[locale])
	}
	return [...files]
}

export function validateApp(raw: unknown, file: string): AppContent {
	const app = raw as AppContent
	if (typeof app.slug !== 'string' || !SLUG.test(app.slug)) fail(file, 'slug must be kebab-case')
	if (RESERVED_SLUGS.has(app.slug)) fail(file, `slug ${app.slug} is a reserved path segment`)
	if (!file.endsWith(`/${app.slug}.json`)) fail(file, `file name must be ${app.slug}.json`)
	translated(app.name, `${file} name`, [
		'en',
		...LOCALES.filter((l) => l !== 'en' && app.name?.[l] !== undefined),
	])
	hubText(app.category, `${file} category`)
	hubText(app.tagline, `${file} tagline`)
	if ('source' in app) fail(file, 'app content must not include repository provenance')
	if (app.services !== undefined) {
		if (!Array.isArray(app.services) || app.services.length === 0)
			fail(file, 'services must be a non-empty list')
		for (const service of app.services) {
			if (!PLATFORM_SERVICES.includes(service)) fail(file, `unknown platform service: ${service}`)
		}
		if (new Set(app.services).size !== app.services.length) fail(file, 'services repeat')
	}
	if (app.catalog !== undefined) {
		if (!APP_GROUPS.includes(app.catalog?.group)) fail(file, 'invalid catalog group')
		const platforms = list(app.catalog.platforms, `${file} catalog platforms`, (platform, at) => {
			if (!CATALOG_PLATFORMS.includes(platform as CatalogPlatform)) fail(at, 'unknown catalog platform')
			return platform
		})
		if (new Set(platforms).size !== platforms.length) fail(file, 'catalog platforms repeat')
		if (platforms.length === 0 && app.availability?.status !== 'coming-soon')
			fail(file, 'expected a verified catalog platform or coming-soon status')
	}
	if (app.icon !== undefined) asset(app.icon, `${file} icon`)
	if (app.external !== undefined) url(app.external, `${file} external`)
	if (app.externalLocales !== undefined) {
		const at = `${file} externalLocales`
		if (!app.external?.startsWith('https://')) fail(at, 'expected an HTTPS product site')
		if (!app.externalLocales || typeof app.externalLocales !== 'object' || Array.isArray(app.externalLocales))
			fail(at, 'expected a locale map')
		const base = new URL(app.external)
		for (const [locale, value] of Object.entries(app.externalLocales)) {
			if (locale === 'en' || !LOCALES.includes(locale as Locale))
				fail(at, 'expected a supported alternate locale')
			const href = url(value, `${at}.${locale}`)
			if (!href.startsWith('https://')) fail(at, 'expected an HTTPS landing')
			const target = new URL(href)
			if (target.origin !== base.origin || target.pathname === base.pathname) {
				fail(at, 'expected a distinct landing path on the same site')
			}
		}
	}
	if (app.publisherPages !== undefined) {
		if (!app.external?.startsWith('https://')) fail(file, 'publisherPages requires an external HTTPS site')
		const origin = new URL(app.external).origin
		for (const kind of ['privacy', 'terms'] as const) {
			const links = text(app.publisherPages?.[kind], `${file} publisherPages.${kind}`)
			for (const locale of APP_LOCALES) {
				const at = `${file} publisherPages.${kind}.${locale}`
				const href = url(links[locale], at)
				if (!href.startsWith('https://') || new URL(href).origin !== origin) {
					fail(at, 'expected a policy URL on the external site')
				}
			}
		}
	} else if (app.external !== undefined) return app
	list(app.description, `${file} description`, text)
	list(app.features, `${file} features`, (f, at) => {
		const feature = f as { title: unknown; body: unknown }
		text(feature.title, `${at}.title`)
		text(feature.body, `${at}.body`)
	})
	if (app.theme !== undefined) {
		for (const mode of ['light', 'dark'] as const) {
			const palette = app.theme[mode] as Record<string, unknown> | undefined
			if (typeof palette !== 'object' || palette === null) fail(file, `theme.${mode}`)
			for (const key of PALETTE_KEYS) {
				const v = palette[key]
				if (typeof v !== 'string' || !HEX_COLOR.test(v)) fail(file, `theme.${mode}.${key} must be #rrggbb`)
			}
		}
	}
	if (app.hero !== undefined) picture(app.hero, `${file} hero`)
	if (app.featuresHeading !== undefined) text(app.featuresHeading, `${file} featuresHeading`)
	if (app.sections !== undefined) {
		list(app.sections, `${file} sections`, (s, at) => {
			const section = s as Section
			text(section.heading, `${at}.heading`)
			if (section.intro !== undefined) text(section.intro, `${at}.intro`)
			if (!['steps', 'cards', 'list'].includes(section.style)) fail(at, 'style must be steps, cards or list')
			list(section.items, `${at}.items`, (item, iat) => {
				const i = item as { title: unknown; body: unknown }
				text(i.title, `${iat}.title`)
				text(i.body, `${iat}.body`)
			})
		})
	}
	if (app.plans !== undefined) {
		text(app.plans.heading, `${file} plans.heading`)
		if (app.plans.intro !== undefined) text(app.plans.intro, `${file} plans.intro`)
		if (app.plans.note !== undefined) text(app.plans.note, `${file} plans.note`)
		list(app.plans.tiers, `${file} plans.tiers`, (tier, at) => {
			const t = tier as PlanTier
			text(t.name, `${at}.name`)
			if (t.price !== undefined) text(t.price, `${at}.price`)
			list(t.items, `${at}.items`, text)
		})
	}
	if (app.screenshots !== undefined) {
		text(app.screenshots.heading, `${file} screenshots.heading`)
		list(app.screenshots.items, `${file} screenshots.items`, picture)
	}
	if (!app.publisherPages || app.availability !== undefined) {
		const status = app.availability?.status
		if (status !== 'coming-soon' && status !== 'available') fail(file, 'availability.status')
		list(app.availability?.stores, `${file} availability.stores`, (s, at) => {
			const store = s as StoreLink
			if (!['app-store', 'google-play', 'web'].includes(store.kind)) fail(at, 'unknown store kind')
			url(store.url, `${at}.url`)
		})
		if (status === 'available' && app.availability?.stores.length === 0) {
			fail(file, 'an available app needs at least one store link')
		}
	}
	email(app.support?.email, `${file} support.email`)
	list(app.support?.faq, `${file} support.faq`, (f, at) => {
		const item = f as { q: unknown; a: unknown }
		text(item.q, `${at}.q`)
		text(item.a, `${at}.a`)
	})
	if (typeof app.privacy?.updated !== 'string' || !DATE.test(app.privacy.updated)) {
		fail(file, 'privacy.updated must be YYYY-MM-DD')
	}
	text(app.privacy.summary, `${file} privacy.summary`)
	list(app.privacy.sections, `${file} privacy.sections`, (s, at) => {
		const section = s as { heading: unknown; body: unknown }
		text(section.heading, `${at}.heading`)
		list(section.body, `${at}.body`, text)
	})
	const apple = app.deepLinks?.apple
	if (apple) {
		list(apple.appIds, `${file} deepLinks.apple.appIds`, (id, at) => {
			if (typeof id !== 'string' || !APPLE_APP_ID.test(id)) fail(at, 'expected TEAMID.bundle.id')
		})
		for (const path of apple.paths ?? []) {
			if (!path.startsWith(`/apps/${app.slug}`)) fail(file, `deep link path outside /apps/${app.slug}`)
		}
	}
	const android = app.deepLinks?.android
	if (android) {
		if (!/^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+$/.test(android.packageName)) {
			fail(file, 'deepLinks.android.packageName')
		}
		list(android.sha256CertFingerprints, `${file} deepLinks.android.sha256CertFingerprints`, (f, at) => {
			if (typeof f !== 'string' || !SHA256_FINGERPRINT.test(f)) fail(at, 'expected an SHA-256 fingerprint')
		})
	}
	return app
}

export function validatePublisher(raw: unknown, file: string): Publisher {
	const p = raw as Publisher
	for (const key of ['legalName', 'companyNumber', 'registeredOffice'] as const) {
		if (typeof p[key] !== 'string' || p[key] === '') fail(file, key)
	}
	hubText(p.jurisdiction, `${file} jurisdiction`)
	email(p.contactEmail, `${file} contactEmail`)
	url(p.site, `${file} site`)
	return p
}
