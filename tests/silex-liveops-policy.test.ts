import { describe, expect, test } from 'bun:test'
import {
	decodeLiveOpsEnvelopeMeta,
	encodeLiveOpsEnvelopeMeta,
	LIVE_OPS_ENVELOPE_META_FINGERPRINT_HEX,
} from '../src/silex/liveops-envelope-wire'
import { loadLiveOpsPolicyWasm } from '../src/silex/liveops-policy'

const U64_MAX = (1n << 64n) - 1n

describe('Silex proved WASM32 liveops_policy + sx-wire LiveOpsEnvelopeMeta', () => {
	test('verifies all 6 proved u64 invariants at 0..=u64::MAX boundaries', () => {
		const k = loadLiveOpsPolicyWasm()
		expect(k.liveops_manifest_size_ok(0n, 32768n)).toBe(0n)
		expect(k.liveops_manifest_size_ok(1n, 32768n)).toBe(1n)
		expect(k.liveops_manifest_size_ok(32768n, 32768n)).toBe(1n)
		expect(k.liveops_manifest_size_ok(32769n, 32768n)).toBe(0n)
		expect(k.liveops_sig_len_ok(64n)).toBe(1n)
		expect(k.liveops_sig_len_ok(63n)).toBe(0n)
		expect(k.liveops_sig_len_ok(65n)).toBe(0n)
		expect(k.liveops_not_expired(U64_MAX, U64_MAX - 1n)).toBe(1n)
		expect(k.liveops_not_expired(U64_MAX, U64_MAX)).toBe(0n)
		expect(k.liveops_notice_len_ok(0n, 280n)).toBe(0n)
		expect(k.liveops_notice_len_ok(280n, 280n)).toBe(1n)
		expect(k.liveops_notice_len_ok(281n, 280n)).toBe(0n)
		expect(k.liveops_notice_count_ok(0n, 9n)).toBe(0n)
		expect(k.liveops_notice_count_ok(9n, 9n)).toBe(1n)
		expect(k.liveops_notice_count_ok(10n, 9n)).toBe(0n)
		expect(k.liveops_ttl_remaining(500n, 420n)).toBe(80n)
		expect(k.liveops_ttl_remaining(420n, 500n)).toBe(0n)
	})

	test('round-trips zero-copy sx-wire LiveOpsEnvelopeMeta and rejects tampering', () => {
		expect(LIVE_OPS_ENVELOPE_META_FINGERPRINT_HEX.length).toBe(64)
		const out = new Uint8Array(256)
		const len = encodeLiveOpsEnvelopeMeta(
			{
				purpose: 'publisher-pages/liveops/v1',
				catalog_sha256: 'a'.repeat(64),
				expires_at: 1800000000n,
				manifest_len: 512,
				sig_len: 64,
				notice_count: 2,
			},
			out,
		)
		const slice = out.subarray(0, len)
		const decoded = decodeLiveOpsEnvelopeMeta(slice)
		const k = loadLiveOpsPolicyWasm()
		expect(decoded.purpose).toBe('publisher-pages/liveops/v1')
		expect(k.liveops_manifest_size_ok(BigInt(decoded.manifest_len), 32768n)).toBe(1n)
		expect(k.liveops_sig_len_ok(BigInt(decoded.sig_len))).toBe(1n)
		expect(k.liveops_notice_count_ok(BigInt(decoded.notice_count), 9n)).toBe(1n)

		expect(() => decodeLiveOpsEnvelopeMeta(slice.subarray(0, len - 1))).toThrow(RangeError)
		const extra = new Uint8Array(len + 1)
		extra.set(slice, 0)
		expect(() => decodeLiveOpsEnvelopeMeta(extra)).toThrow(RangeError)
		const badUtf8 = slice.slice()
		badUtf8[4] = 0xff
		expect(() => decodeLiveOpsEnvelopeMeta(badUtf8)).toThrow()
	})
})
