import { test, expect, type APIRequestContext } from '@playwright/test';
import { createHash } from 'crypto';

// ────────────────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────────────────

function sha256(input: string): string {
	return createHash('sha256').update(input).digest('hex');
}

interface PollFixture {
	pollId: string;
	adminToken: string;
	questions: Array<{ id: string; options: Array<{ id: string }> }>;
}

/** Create a poll via API and return pollId + adminToken + first question/option ids */
async function createPoll(
	request: APIRequestContext,
	opts: {
		title?: string;
		questions?: Array<{ text: string; options: Array<{ text: string }> }>;
	} = {}
): Promise<PollFixture> {
	const questions = opts.questions ?? [
		{ text: 'Q1', options: [{ text: 'A' }, { text: 'B' }] },
		{ text: 'Q2', options: [{ text: 'C' }, { text: 'D' }] },
	];

	const res = await request.post('/api/polls', {
		data: {
			title: opts.title ?? 'E2E Test Poll',
			brandColor: '#6366f1',
			allowComments: true,
			questions,
		},
	});

	expect(res.status()).toBe(201);
	const body = await res.json();
	const { pollId, adminToken } = body;

	// Fetch questions so tests have real question/option IDs
	const pollRes = await request.get(`/api/polls/${pollId}`);
	const pollBody = await pollRes.json();

	return { pollId, adminToken, questions: pollBody.questions };
}

// ────────────────────────────────────────────────────────────────────────────
// Test suite
// ────────────────────────────────────────────────────────────────────────────

// We use two shared fixtures:
//   poll2q  — 2-question poll (used for most tests)
//   poll1q  — 1-question poll (409 and disabled-button tests)
//   pollClose — dedicated poll for close tests so state doesn't leak

let poll2q: PollFixture;
let poll1q: PollFixture;
let pollClose: PollFixture;

test.beforeAll(async ({ request }) => {
	[poll2q, poll1q, pollClose] = await Promise.all([
		createPoll(request, {
			title: 'E2E 2-Question Poll',
			questions: [
				{ text: 'Favourite color?', options: [{ text: 'Red' }, { text: 'Blue' }] },
				{ text: 'Favourite shape?', options: [{ text: 'Circle' }, { text: 'Square' }] },
			],
		}),
		createPoll(request, {
			title: 'E2E 1-Question Poll',
			questions: [{ text: 'Only question?', options: [{ text: 'Yes' }, { text: 'No' }] }],
		}),
		createPoll(request, {
			title: 'E2E Close-Poll Test',
			questions: [{ text: 'Will this close?', options: [{ text: 'Yes' }, { text: 'No' }] }],
		}),
	]);
});

// ────────────────────────────────────────────────────────────────────────────
// 1 & 2 — SSE stream
// We cannot use page.request for SSE — the Playwright API request context
// blocks on the response body and times out for long-lived streams.
// Instead, open the page and use page.evaluate() + fetch + AbortController
// to read only the first chunk and inspect headers.
// ────────────────────────────────────────────────────────────────────────────

test('SSE stream returns text/event-stream content-type', async ({ page }) => {
	await page.goto('/');  // any valid page so we have a browsing context

	const streamUrl = `/api/polls/${poll2q.pollId}/stream`;
	const result = await page.evaluate(async (url: string) => {
		const ac = new AbortController();
		// Abort after 1.5 s — enough to receive headers
		const timer = setTimeout(() => ac.abort(), 1500);
		try {
			const res = await fetch(url, { signal: ac.signal });
			clearTimeout(timer);
			// Kick off reading so the abort fires on the body, not the headers
			res.body?.getReader().read().catch(() => {});
			ac.abort();
			return { contentType: res.headers.get('content-type') ?? '' };
		} catch {
			// AbortError is expected — headers were already received
			return { contentType: '' };
		}
	}, streamUrl);

	expect(result.contentType).toContain('text/event-stream');
});

test('SSE stream body includes connected event', async ({ page }) => {
	await page.goto('/');

	const streamUrl = `/api/polls/${poll2q.pollId}/stream`;
	const result = await page.evaluate(async (url: string) => {
		const ac = new AbortController();
		let text = '';
		try {
			const res = await fetch(url, { signal: ac.signal });
			const reader = res.body!.getReader();
			const decoder = new TextDecoder();
			// Read until we see the connected event or 2 s pass
			const deadline = Date.now() + 2000;
			while (Date.now() < deadline) {
				const { done, value } = await reader.read();
				if (done) break;
				text += decoder.decode(value, { stream: true });
				if (text.includes('"type":"connected"')) break;
			}
			ac.abort();
		} catch {
			// AbortError expected
		}
		return { text };
	}, streamUrl);

	expect(result.text).toContain('"type":"connected"');
});

// ────────────────────────────────────────────────────────────────────────────
// 3 — Advance question: 401 on bad token
// ────────────────────────────────────────────────────────────────────────────

test('Advance question returns 401 on bad token', async ({ request }) => {
	const res = await request.fetch(
		`/api/polls/${poll2q.pollId}/active-question?token=definitely-wrong`,
		{ method: 'PATCH' }
	);
	expect(res.status()).toBe(401);
});

// ────────────────────────────────────────────────────────────────────────────
// 4 — Advance question: 409 on last question (1-question poll)
// ────────────────────────────────────────────────────────────────────────────

test('Advance question returns 409 when already on last question', async ({ request }) => {
	const res = await request.fetch(
		`/api/polls/${poll1q.pollId}/active-question?token=${poll1q.adminToken}`,
		{ method: 'PATCH' }
	);
	expect(res.status()).toBe(409);
});

// ────────────────────────────────────────────────────────────────────────────
// 5 — Advance question: 200 and index advances (2-question poll)
// ────────────────────────────────────────────────────────────────────────────

test('Advance question returns 200 and advances activeQuestionIndex', async ({ request }) => {
	// Use a dedicated poll so this test is idempotent on re-run
	const poll = await createPoll(request, {
		title: 'E2E Advance Test',
		questions: [
			{ text: 'Step 1', options: [{ text: 'A' }, { text: 'B' }] },
			{ text: 'Step 2', options: [{ text: 'C' }, { text: 'D' }] },
		],
	});
	const res = await request.fetch(
		`/api/polls/${poll.pollId}/active-question?token=${poll.adminToken}`,
		{ method: 'PATCH' }
	);
	expect(res.status()).toBe(200);
	const body = await res.json();
	expect(body.activeQuestionIndex).toBe(1);
});

// ────────────────────────────────────────────────────────────────────────────
// 6 — Live page renders dark layout
// ────────────────────────────────────────────────────────────────────────────

test('Live page renders dark background', async ({ page }) => {
	await page.goto(`/poll/${poll2q.pollId}/live`);
	// The root div has class bg-gray-950
	const root = page.locator('div.bg-gray-950').first();
	await expect(root).toBeVisible();
});

// ────────────────────────────────────────────────────────────────────────────
// 7 — Live page shows question text
// ────────────────────────────────────────────────────────────────────────────

test('Live page shows active question text', async ({ page }) => {
	await page.goto(`/poll/${poll2q.pollId}/live`);
	await expect(page.getByText('Favourite color?')).toBeVisible({ timeout: 5000 });
});

// ────────────────────────────────────────────────────────────────────────────
// 8 — Live page: no host controls without admin param
// ────────────────────────────────────────────────────────────────────────────

test('Live page has no Next Question button without admin param', async ({ page }) => {
	await page.goto(`/poll/${poll2q.pollId}/live`);
	// Cannot use networkidle — SSE keeps the connection open forever.
	// Wait for the page to hydrate (question text is a reliable marker).
	await expect(page.getByText('Favourite color?')).toBeVisible({ timeout: 5000 });
	await expect(page.getByRole('button', { name: /next question/i })).not.toBeVisible();
});

// ────────────────────────────────────────────────────────────────────────────
// 9 — Live page: host controls visible with admin param
// ────────────────────────────────────────────────────────────────────────────

test('Live page shows Next Question button with admin param', async ({ page }) => {
	await page.goto(`/poll/${poll2q.pollId}/live?admin=${poll2q.adminToken}`);
	await expect(page.getByRole('button', { name: /next question/i })).toBeVisible({ timeout: 5000 });
});

// ────────────────────────────────────────────────────────────────────────────
// 10 — Live page: Next Question disabled on last question
// ────────────────────────────────────────────────────────────────────────────

test('Live page Next Question button is disabled on a 1-question poll', async ({ page }) => {
	await page.goto(`/poll/${poll1q.pollId}/live?admin=${poll1q.adminToken}`);
	const btn = page.getByRole('button', { name: /next question/i });
	await expect(btn).toBeVisible({ timeout: 5000 });
	await expect(btn).toBeDisabled();
});

// ────────────────────────────────────────────────────────────────────────────
// 11 — Admin page shows real QR code SVG (not placeholder text)
// ────────────────────────────────────────────────────────────────────────────

test('Admin page shows SVG QR code inside QR Code card', async ({ page }) => {
	await page.goto(`/poll/${poll2q.pollId}/admin?token=${poll2q.adminToken}`);
	// voterUrl is set in onMount, so we need to wait for it
	await page.waitForTimeout(2000);
	// The QR Code card contains an <svg> element rendered by QrCode.svelte
	const svg = page.locator('svg').first();
	await expect(svg).toBeVisible({ timeout: 5000 });
	// No placeholder text
	await expect(page.getByText('Phase 3')).not.toBeVisible();
});

// ────────────────────────────────────────────────────────────────────────────
// 12 — Vote submission returns 201
// ────────────────────────────────────────────────────────────────────────────

test('Vote submission returns 201', async ({ request }) => {
	const q = poll2q.questions[0];
	const optionId = q.options[0].id;
	const hash = sha256('e2e-test-voter-unique-1');

	const res = await request.post(`/api/polls/${poll2q.pollId}/votes`, {
		data: {
			questionId: q.id,
			optionIds: [optionId],
			voterTokenHash: hash,
		},
	});
	expect(res.status()).toBe(201);
});

// ────────────────────────────────────────────────────────────────────────────
// 13 — Duplicate vote returns 409
// ────────────────────────────────────────────────────────────────────────────

test('Duplicate vote returns 409', async ({ request }) => {
	const q = poll2q.questions[0];
	const optionId = q.options[0].id;
	// Use a distinct hash so it doesn't collide with test 12 but is deterministic for the duplicate
	const hash = sha256('e2e-test-voter-duplicate-check');

	const payload = {
		questionId: q.id,
		optionIds: [optionId],
		voterTokenHash: hash,
	};

	const first = await request.post(`/api/polls/${poll2q.pollId}/votes`, { data: payload });
	// First may be 201 or 409 if tests are run multiple times; either way, second must be 409
	expect([201, 409]).toContain(first.status());

	const second = await request.post(`/api/polls/${poll2q.pollId}/votes`, { data: payload });
	expect(second.status()).toBe(409);
});

// ────────────────────────────────────────────────────────────────────────────
// 14 — Close poll: 401 on bad token
// ────────────────────────────────────────────────────────────────────────────

test('Close poll returns 401 on bad token', async ({ request }) => {
	const res = await request.post(`/api/polls/${pollClose.pollId}/close?token=bad-token`);
	expect(res.status()).toBe(401);
});

// ────────────────────────────────────────────────────────────────────────────
// 15 — Close poll: 200 with valid token
// ────────────────────────────────────────────────────────────────────────────

test('Close poll returns 200 with valid token', async ({ request }) => {
	const res = await request.post(
		`/api/polls/${pollClose.pollId}/close?token=${pollClose.adminToken}`
	);
	expect(res.status()).toBe(200);
	const body = await res.json();
	expect(body.status).toBe('closed');
});

// ────────────────────────────────────────────────────────────────────────────
// 16 — Live page shows "Poll Closed" after close
// ────────────────────────────────────────────────────────────────────────────

test('Live page shows Poll Closed after poll is closed', async ({ request, page }) => {
	// Create a dedicated poll just for this UI test
	const poll = await createPoll(request, {
		title: 'E2E Close UI Test',
		questions: [{ text: 'Close me', options: [{ text: 'A' }, { text: 'B' }] }],
	});

	// Close it via API
	await request.post(`/api/polls/${poll.pollId}/close?token=${poll.adminToken}`);

	// Navigate to live page and check
	await page.goto(`/poll/${poll.pollId}/live`);
	await expect(page.getByText('Poll Closed')).toBeVisible({ timeout: 5000 });
});

// ────────────────────────────────────────────────────────────────────────────
// 17 — Voter page shows vote option buttons
// ────────────────────────────────────────────────────────────────────────────

test('Voter page shows option buttons for active question', async ({ page }) => {
	await page.goto(`/poll/${poll2q.pollId}`);
	// Option buttons should appear for the active question (Q1: Red, Blue)
	await expect(page.getByRole('button', { name: 'Red' })).toBeVisible({ timeout: 5000 });
	await expect(page.getByRole('button', { name: 'Blue' })).toBeVisible({ timeout: 5000 });
});
