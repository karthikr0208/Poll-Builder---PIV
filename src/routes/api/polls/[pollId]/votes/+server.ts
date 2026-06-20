import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { polls, questions, votes } from '$lib/server/schema';
import { eq, and, sql, countDistinct } from 'drizzle-orm';
import { broadcast } from '$lib/server/sse';
import { checkRateLimit, getClientIp } from '$lib/server/rate-limit';

export const POST: RequestHandler = async ({ params, request }) => {
	const body = await request.json();
	const { questionId, optionIds, voterTokenHash } = body;

	// Validate inputs
	if (!voterTokenHash || !/^[0-9a-f]{64}$/i.test(voterTokenHash)) {
		return json({ error: 'validation_error', message: 'Invalid voter token hash' }, { status: 400 });
	}
	if (!Array.isArray(optionIds) || optionIds.length === 0) {
		return json({ error: 'validation_error', message: 'optionIds must be a non-empty array' }, { status: 400 });
	}
	if (!questionId || typeof questionId !== 'string') {
		return json({ error: 'validation_error', message: 'questionId is required' }, { status: 400 });
	}

	if (!checkRateLimit(getClientIp(request), 'vote')) {
		return json({ error: 'rate_limit_exceeded' }, { status: 429, headers: { 'Retry-After': '60' } });
	}

	// Load poll
	const [poll] = await db.select().from(polls).where(eq(polls.id, params.pollId));
	if (!poll) return json({ error: 'not_found' }, { status: 404 });

	// Check poll is open
	if (poll.status === 'closed') {
		return json({ error: 'poll_closed' }, { status: 403 });
	}
	if (poll.expiresAt && poll.expiresAt < new Date()) {
		await db.update(polls).set({ status: 'closed' }).where(eq(polls.id, params.pollId));
		broadcast(params.pollId, { type: 'poll-closed' });
		return json({ error: 'poll_closed' }, { status: 403 });
	}
	if (poll.maxVotes) {
		const [{ value: distinctVoters }] = await db
			.select({ value: countDistinct(votes.voterTokenHash) })
			.from(votes)
			.where(eq(votes.pollId, params.pollId));
		if (distinctVoters >= poll.maxVotes) {
			await db.update(polls).set({ status: 'closed' }).where(eq(polls.id, params.pollId));
			broadcast(params.pollId, { type: 'poll-closed' });
			return json({ error: 'poll_closed' }, { status: 403 });
		}
	}

	// Load question and verify it is active
	const [question] = await db.select().from(questions).where(eq(questions.id, questionId));
	if (!question || question.pollId !== params.pollId) {
		return json({ error: 'not_found' }, { status: 404 });
	}
	// Single-choice dedup check
	if (!question.allowMulti) {
		const existing = await db
			.select()
			.from(votes)
			.where(and(eq(votes.voterTokenHash, voterTokenHash), eq(votes.questionId, questionId)));
		if (existing.length > 0) {
			return json({ error: 'already_voted' }, { status: 409 });
		}
	}

	// Insert votes (unique constraint handles race conditions silently)
	await db
		.insert(votes)
		.values(
			optionIds.map((optionId: string) => ({
				pollId: params.pollId,
				questionId,
				optionId,
				voterTokenHash,
			}))
		)
		.onConflictDoNothing();

	// Query updated counts for this question
	const countRows = await db
		.select({
			optionId: votes.optionId,
			count: sql<number>`cast(count(*) as int)`,
		})
		.from(votes)
		.where(eq(votes.questionId, questionId))
		.groupBy(votes.optionId);

	const counts = Object.fromEntries(countRows.map((r) => [r.optionId, r.count]));
	const total = Object.values(counts).reduce((s, n) => s + n, 0);

	broadcast(params.pollId, { type: 'vote-update', questionId, counts, total });

	return json({ success: true }, { status: 201 });
};
