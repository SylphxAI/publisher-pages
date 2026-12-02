import { expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { disclosureRules, scanPublicArtifacts } from '../scripts/check-public-artifacts'

const banned = {
	'other entity': ['Cubeage', 'Epiow', 'Ozyrix', 'Sunbreak', 'HKMT', 'Big2', 'Mahjong', 'Boshiho'],
	'internal infrastructure': [
		'Keel',
		'AnyAgents',
		'DE-1',
		'FR-1',
		'Talos',
		'K8s',
		'Cilium',
		'Envoy',
		'OpenBao',
		'Valkey',
		'Hetzner',
		'OVH',
		'EPYC',
		'llvmpipe',
		'ssr126x',
		'Cloudflare',
	],
	'internal AI model or provider': [
		'gemini-4',
		'gpt-6',
		'claude',
		'claude-fable',
		'deepseek3',
		'OpenAI',
		'Anthropic',
	],
	'runner path': ['/home/runner/work', 'agent-data'],
	'edge rewrites': ['<!--email_off-->', '<!--/email_off-->', 'data-cfemail', '/cdn-cgi/foo'],
	'repository provenance': [
		'SylphxAI/unpublished-project',
		'https://github.com/SylphxAI/repomap/blob/main/src/lib.rs',
	],
	'commit ID': ['0123456789abcdef0123456789abcdef01234567'],
	'internal cost formula': ['fx_rate', 'gross_margin_pct', 'cost_per_token', 'output_token_rate'],
}

for (const [rule, examples] of Object.entries(banned)) {
	test.each(examples)(`${rule} rejects %s in public copy`, (example) => {
		expect(disclosureRules(`prefix (${example.toUpperCase()}) suffix`)).toContain(rule)
	})
}

test('scans literal and decoded text in markup, URLs and JSON', () => {
	expect(disclosureRules('<!-- K&#101;el -->')).toContain('internal infrastructure')
	expect(disclosureRules('https://sylphx.com/apps/%65piow')).toContain('other entity')
	expect(disclosureRules(String.raw`{"model":"g\u0070t-example"}`)).toContain('internal AI model or provider')
	expect(disclosureRules(String.raw`https:\/\/github.com\/SylphxAI\/unpublished-project`)).toContain(
		'repository provenance',
	)
})

test('preserves public open-source roots, required disclosures, service categories and nearby words', () => {
	expect(
		disclosureRules(
			[
				'https://github.com/SylphxAI/readme-mark',
				'https://github.com/SylphxAI/repomap',
				'Stripe handles payments.',
				'Hosting, Data, AI · hi@sylphx.com · Sylphx Limited',
				'An even-keeled convoy; ABCOVH42; .carousel { margin: 0; }',
				'a'.repeat(64),
			].join('\n'),
		),
	).toEqual([])
})

async function temporaryTree(run: (root: string) => Promise<void>) {
	const root = await mkdtemp(join(tmpdir(), 'public-artifacts-'))
	try {
		await run(root)
	} finally {
		await rm(root, { recursive: true, force: true })
	}
}

test('walks every nested file, dot directory and path, without logging credentials', () =>
	temporaryTree(async (root) => {
		await mkdir(join(root, '.well-known'))
		await mkdir(join(root, 'assets', 'nested'), { recursive: true })
		const credential = `sk_test_${'0'.repeat(24)}`
		const probes = [
			['.well-known/apple-app-site-association', '{"appId":"TEAM123456.app.mahjong"}', 'other entity'],
			['.well-known/assetlinks.json', '[{"name":"agent-data"}]', 'runner path'],
			['assets/nested/index.html', '<!-- Keel -->', 'internal infrastructure'],
			['assets/nested/theme.css', '/* Claude-fable */', 'internal AI model or provider'],
			['assets/nested/bundle.js', '//# sourceMappingURL=/home/runner/work/site.js.map', 'runner path'],
			['assets/nested/metadata', credential, 'credential'],
			['assets/nested/icon.svg', '<svg><desc>Cubeage</desc></svg>', 'other entity'],
			[
				'assets/nested/card.bin',
				Buffer.from('\x00\xffproducer=AnyAgents\x00', 'latin1'),
				'internal infrastructure',
			],
		] as const
		for (const [name, content] of probes) await writeFile(join(root, name), content)
		await writeFile(join(root, 'assets', 'ssr126.png'), 'legitimate body')
		const result = await scanPublicArtifacts(root)
		expect(result.files).toBe(probes.length + 1)
		for (const [name, , rule] of probes)
			expect(result.violations).toContain(`${JSON.stringify(name)}: ${rule}`)
		expect(result.violations).toContain('[redacted artifact path]: forbidden path (internal infrastructure)')
		expect(result.violations.join('\n')).not.toContain(credential)
		expect(result.violations.join('\n')).not.toContain('ssr126')
	}))

test('the CLI exits nonzero for invalid artifacts and accepts a clean tree', () =>
	temporaryTree(async (root) => {
		const cli = () =>
			Bun.spawnSync([process.execPath, join(import.meta.dir, '../scripts/check-public-artifacts.ts'), root])
		expect(cli().exitCode).toBe(1) // empty output is not proof
		await writeFile(join(root, 'public.html'), '<p>Stripe handles payments.</p>')
		expect(cli().exitCode).toBe(0)
		await writeFile(join(root, 'public.html'), 'Rendered by DE-1')
		expect(cli().exitCode).toBe(1)
		await writeFile(join(root, 'public.html'), Uint8Array.of(0xff))
		expect(cli().exitCode).toBe(1)
		await writeFile(join(root, 'public.html'), '<p>Clean</p>')
		await symlink('public.html', join(root, 'link.html'))
		expect(cli().exitCode).toBe(1)
	}))
