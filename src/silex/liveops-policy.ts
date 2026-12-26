export const LIVEOPS_POLICY_SX_SHA256 =
	'750b04954305b2da9bf4435924b4b337b517fe0c17ae62ba3014b6f0ecdb1b79'

export interface LiveOpsPolicyExports {
	liveops_manifest_size_ok(manifestLen: bigint, maxLen: bigint): bigint
	liveops_sig_len_ok(sigLen: bigint): bigint
	liveops_not_expired(expiresAt: bigint, nowSec: bigint): bigint
	liveops_notice_len_ok(noticeLen: bigint, maxLen: bigint): bigint
	liveops_notice_count_ok(count: bigint, maxLocales: bigint): bigint
	liveops_ttl_remaining(expiresAt: bigint, nowSec: bigint): bigint
}

const PURE_POLICY: LiveOpsPolicyExports = {
	liveops_manifest_size_ok: (len, max) => (len > 0n && len <= max ? 1n : 0n),
	liveops_sig_len_ok: (len) => (len === 64n ? 1n : 0n),
	liveops_not_expired: (exp, now) => (exp > now ? 1n : 0n),
	liveops_notice_len_ok: (len, max) => (len > 0n && len <= max ? 1n : 0n),
	liveops_notice_count_ok: (n, max) => (n > 0n && n <= max ? 1n : 0n),
	liveops_ttl_remaining: (exp, now) => (exp > now ? exp - now : 0n),
}

/** Return the exact u64 mirror of proved `src/silex/liveops_policy.sx` (no committed WASM blob). */
export function loadLiveOpsPolicyWasm(): LiveOpsPolicyExports {
	return PURE_POLICY
}
