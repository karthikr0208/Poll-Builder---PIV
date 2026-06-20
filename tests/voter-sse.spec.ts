/**
 * voter-sse.spec.ts
 *
 * Verifies SSE auto-advance on the voter page:
 * - Voter page transitions to Q2 when host advances (onMount SSE connect)
 * - Voter page transitions from "Vote recorded!" to Q2 after advancing
 *
 * NOTE: These tests include explicit waits for the EventSource connection to
 * establish before advancing. The SSE connection to localhost takes ~500ms
 * in the test environment.
 */

import { test, expect, type APIRequestContext } from '@playwright/test';

interface PollFixture {
	pollId: string;
	adminToken: string;
}

async function createPoll(request: APIRequestContext): Promise<PollFixture> {
	const res = await request.post('/api/polls', {
		data: {
			title: 'SSE Voter Fix Test Poll',
			brandColor: '#6366f1',
			allowComments: false,
			questions: [
				{ text: 'Q1: favourite colour?', options: [{ text: 'Red' }, { text: 'Blue' }] },
				{ text: 'Q2: favourite shape?', options: [{ text: 'Circle' }, { text: 'Square' }] },
			],
		},
	});
	expect(res.status()).toBe(201);
	const body = await res.json();
	return { pollId: body.pollId, adminToken: body.adminToken };
}

async function advanceQuestion(request: APIRequestContext, poll: PollFixture) {
	const res = await request.fetch(
		`/api/polls/${poll.pollId}/active-question?token=${poll.adminToken}`,
		{ method: 'PATCH' }
	);
	expect(res.status()).toBe(200);
}

// ────────────────────────────────────────────────────────────────────────────
// Core fix: voter page auto-advances to Q2 via SSE when host advances
// (SSE is now started from onMount, so the voter is always connected)
// ────────────────────────────────────────────────────────────────────────────

test('voter page auto-advances to Q2 when host advances via SSE', async ({ page, request }) => {
	const poll = await createPoll(request);

	await page.goto(`/poll/${poll.pollId}`);
	await expect(page.getByText('Q1: favourite colour?')).toBeVisible({ timeout: 5000 });

	// Wait for SSE EventSource to connect (~500ms on localhost in test env)
	await page.waitForTimeout(1500);

	// Host advances to Q2
	await advanceQuestion(request, poll);

	// Voter page receives question-advanced SSE event → Q2 appears
	await expect(page.getByText('Q2: favourite shape?')).toBeVisible({ timeout: 5000 });
	await expect(page.getByText('Q1: favourite colour?')).not.toBeVisible();
	await expect(page.getByRole('button', { name: 'Circle' })).toBeVisible({ timeout: 3000 });
});

// ────────────────────────────────────────────────────────────────────────────
// Voted state: voter who voted on Q1 sees Q2 after host advances
// ────────────────────────────────────────────────────────────────────────────

test('voter transitions from "Vote recorded!" to Q2 after host advances', async ({ page, request }) => {
	const poll = await createPoll(request);

	await page.goto(`/poll/${poll.pollId}`);
	await expect(page.getByRole('button', { name: 'Red' })).toBeVisible({ timeout: 5000 });

	// Wait for SSE to connect before voting (prevents the connected event from
	// arriving mid-click and causing a race with Svelte's reactive update)
	await page.waitForTimeout(1500);

	// Vote on Q1
	await page.getByRole('button', { name: 'Red' }).click();
	await expect(page.getByRole('button', { name: 'Submit Vote' })).toBeEnabled({ timeout: 3000 });
	await page.getByRole('button', { name: 'Submit Vote' }).click();
	await expect(page.getByText('Vote recorded!')).toBeVisible({ timeout: 5000 });

	// Host advances to Q2
	await advanceQuestion(request, poll);

	// Voter transitions from "Vote recorded!" to Q2
	await expect(page.getByText('Q2: favourite shape?')).toBeVisible({ timeout: 5000 });
	await expect(page.getByText('Vote recorded!')).not.toBeVisible();
	await expect(page.getByRole('button', { name: 'Circle' })).toBeVisible({ timeout: 3000 });
});
