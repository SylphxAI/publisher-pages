import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export const LIVEOPS_POLICY_WASM_SHA256 =
	'3e781044199f81e2ac4f0124f15f60cc0628f5100d603f012319ace2b1b744c9'

export interface LiveOpsPolicyExports {
	liveops_manifest_size_ok(manifestLen: bigint, maxLen: bigint): bigint
	liveops_sig_len_ok(sigLen: bigint): bigint
	liveops_not_expired(expiresAt: bigint, nowSec: bigint): bigint
	liveops_notice_len_ok(noticeLen: bigint, maxLen: bigint): bigint
	liveops_notice_count_ok(count: bigint, maxLocales: bigint): bigint
	liveops_ttl_remaining(expiresAt: bigint, nowSec: bigint): bigint
}

let cached: LiveOpsPolicyExports | null = null

/** Load and SHA-256-verify the proved Silex `liveops_policy.wasm` module (`974 B`, `tv=6/6`). */
export function loadLiveOpsPolicyWasm(): LiveOpsPolicyExports {
	if (cached !== null) return cached
	const wasmBytes = readFileSync(new URL('./liveops_policy.wasm', import.meta.url))
	const actual = createHash('sha256').update(wasmBytes).digest('hex')
	if (actual !== LIVEOPS_POLICY_WASM_SHA256) {
		throw new Error(
			`liveops_policy.wasm digest mismatch: expected ${LIVEOPS_POLICY_WASM_SHA256}, got ${actual}`,
		)
	}
	const mod = new WebAssembly.Module(wasmBytes)
	const inst = new WebAssembly.Instance(mod, {})
	const raw = inst.exports as unknown as LiveOpsPolicyExports
	cached = {
		liveops_manifest_size_ok: (len, max) => BigInt.asUintN(64, raw.liveops_manifest_size_ok(len, max)),
		liveops_sig_len_ok: (len) => BigInt.asUintN(64, raw.liveops_sig_len_ok(len)),
		liveops_not_expired: (exp, now) => BigInt.asUintN(64, raw.liveops_not_expired(exp, now)),
		liveops_notice_len_ok: (len, max) => BigInt.asUintN(64, raw.liveops_notice_len_ok(len, max)),
		liveops_notice_count_ok: (n, max) => BigInt.asUintN(64, raw.liveops_notice_count_ok(n, max)),
		liveops_ttl_remaining: (exp, now) => BigInt.asUintN(64, raw.liveops_ttl_remaining(exp, now)),
	}
	return cached
}
