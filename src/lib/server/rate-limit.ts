const MAX_TOKENS = 10;
const REFILL_RATE = 10 / 60; // tokens per second
const PRUNE_IDLE_MS = 5 * 60 * 1000;

interface Bucket {
	tokens: number;
	lastRefill: number;
}

// Use globalThis so the Map survives Vite HMR module re-evaluation in dev mode
const g = globalThis as typeof globalThis & { _piv_rate_buckets?: Map<string, Bucket> };
if (!g._piv_rate_buckets) g._piv_rate_buckets = new Map();
const buckets = g._piv_rate_buckets;

export function checkRateLimit(ip: string, key: string): boolean {
	const bucketKey = `${ip}:${key}`;
	const now = Date.now();

	// Prune stale entries
	for (const [k, b] of buckets) {
		if (now - b.lastRefill > PRUNE_IDLE_MS) buckets.delete(k);
	}

	let bucket = buckets.get(bucketKey);
	if (!bucket) {
		bucket = { tokens: MAX_TOKENS, lastRefill: now };
		buckets.set(bucketKey, bucket);
	}

	const elapsed = (now - bucket.lastRefill) / 1000;
	bucket.tokens = Math.min(MAX_TOKENS, bucket.tokens + elapsed * REFILL_RATE);
	bucket.lastRefill = now;

	if (bucket.tokens < 1) return false;

	bucket.tokens -= 1;
	return true;
}

export function getClientIp(request: Request): string {
	return (
		request.headers.get('x-forwarded-for')?.split(',')[0].trim() ??
		request.headers.get('cf-connecting-ip') ??
		'127.0.0.1'
	);
}
