import { expect, test } from 'bun:test'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadSite, renderSite } from '../src/build'
import { validateTool } from '../src/content'
import { LOCALES } from '../src/locales'
import { localized } from '../src/render'

const tool = {
	name: 'Example tool',
	url: 'https://example.com/tool',
	summary: {
		en: 'Example in English',
		de: 'Beispiel auf Deutsch',
		es: 'Ejemplo en español',
		fr: 'Exemple en français',
		ja: '日本語の例',
		ko: '한국어 예시',
		'pt-BR': 'Exemplo em português',
		'zh-Hans': '示例工具',
		'zh-Hant': '範例工具',
	},
}

test('a standalone tool record appears in every hub without editing an index', async () => {
	const fixture = await mkdtemp(join(tmpdir(), 'publisher-tools-'))
	try {
		await mkdir(join(fixture, 'apps'))
		await mkdir(join(fixture, 'tools'))
		await cp(join(import.meta.dir, '../content/publisher.json'), join(fixture, 'publisher.json'))
		await writeFile(join(fixture, 'tools', '99-example.json'), JSON.stringify(tool))
		const files = await renderSite(await loadSite(fixture))
		for (const locale of LOCALES) {
			const html = files.get(`${localized(locale, '/apps').slice(1)}/index.html`)
			expect(html).toContain(tool.summary[locale])
			expect(html).toContain(tool.url)
		}
		expect(files.get('apps/index.json')).not.toContain(tool.name)
	} finally {
		await rm(fixture, { recursive: true, force: true })
	}
})

test('rejects missing translations and non-HTTPS tool links', () => {
	expect(() => validateTool({ ...tool, summary: { en: 'English only' } }, 'tool.json')).toThrow('missing de')
	expect(() => validateTool({ ...tool, url: '//example.com/tool' }, 'tool.json')).toThrow(
		'expected an https://',
	)
})
