import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Must import after vi.mock so we can control the Map state
// We directly test the exported functions with real timing via fake timers

describe('rate-limit', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
		// Reset module to clear the bucket Map between tests
		vi.resetModules();
	});

	async function getModule() {
		return await import('./server/rate-limit');
	}

	it('allows the first request', async () => {
		const { checkRateLimit } = await getModule();
		expect(checkRateLimit('1.2.3.4', 'vote')).toBe(true);
	});

	it('allows the 10th request', async () => {
		const { checkRateLimit } = await getModule();
		for (let i = 0; i < 9; i++) checkRateLimit('10.0.0.1', 'vote');
		expect(checkRateLimit('10.0.0.1', 'vote')).toBe(true);
	});

	it('blocks the 11th request', async () => {
		const { checkRateLimit } = await getModule();
		for (let i = 0; i < 10; i++) checkRateLimit('11.0.0.1', 'vote');
		expect(checkRateLimit('11.0.0.1', 'vote')).toBe(false);
	});

	it('tokens refill after 60 s', async () => {
		const { checkRateLimit } = await getModule();
		for (let i = 0; i < 10; i++) checkRateLimit('12.0.0.1', 'vote');
		expect(checkRateLimit('12.0.0.1', 'vote')).toBe(false);
		vi.advanceTimersByTime(60_000);
		expect(checkRateLimit('12.0.0.1', 'vote')).toBe(true);
	});

	it('different keys are independent', async () => {
		const { checkRateLimit } = await getModule();
		for (let i = 0; i < 10; i++) checkRateLimit('13.0.0.1', 'vote');
		// same IP, different key — should still have full tokens
		expect(checkRateLimit('13.0.0.1', 'comment')).toBe(true);
	});

	it('getClientIp prefers X-Forwarded-For', async () => {
		const { getClientIp } = await getModule();
		const req = new Request('http://localhost', {
			headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
		});
		expect(getClientIp(req)).toBe('1.2.3.4');
	});

	it('getClientIp falls back to cf-connecting-ip', async () => {
		const { getClientIp } = await getModule();
		const req = new Request('http://localhost', {
			headers: { 'cf-connecting-ip': '5.6.7.8' },
		});
		expect(getClientIp(req)).toBe('5.6.7.8');
	});

	it('getClientIp falls back to default', async () => {
		const { getClientIp } = await getModule();
		const req = new Request('http://localhost');
		expect(getClientIp(req)).toBe('127.0.0.1');
	});
});
