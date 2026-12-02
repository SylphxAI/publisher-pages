/** BCP 47 tags and their autonyms, ordered with English first, then by tag. */
export const LANGUAGE_NAMES = {
	en: 'English',
	de: 'Deutsch',
	es: 'Español',
	fr: 'Français',
	ja: '日本語',
	ko: '한국어',
	'pt-BR': 'Português (Brasil)',
	'zh-Hans': '简体中文',
	'zh-Hant': '繁體中文',
} as const

export type Locale = keyof typeof LANGUAGE_NAMES
export const LOCALES = Object.keys(LANGUAGE_NAMES) as Locale[]
export type LocalizedText = Record<Locale, string>

/** Full standalone landing, privacy, terms and support editions. */
export const APP_LOCALES = ['en', 'zh-Hant'] as const satisfies readonly Locale[]
export type AppLocale = (typeof APP_LOCALES)[number]

export function localeSegment(locale: Locale): string {
	return locale === 'en' ? '' : locale.toLowerCase()
}

/** Use English labels in the English edition, and identify autonyms by their own language elsewhere. */
export const ENGLISH_LANGUAGE_NAMES: LocalizedText = {
	en: 'English',
	de: 'German',
	es: 'Spanish',
	fr: 'French',
	ja: 'Japanese',
	ko: 'Korean',
	'pt-BR': 'Portuguese (Brazil)',
	'zh-Hans': 'Chinese (Simplified)',
	'zh-Hant': 'Chinese (Traditional)',
}
