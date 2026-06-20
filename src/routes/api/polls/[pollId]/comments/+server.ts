import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { polls, comments } from '$lib/server/schema';
import { eq, lt, and, desc } from 'drizzle-orm';
import { checkRateLimit, getClientIp } from '$lib/server/rate-limit';

export const GET: RequestHandler = async ({ params, url }) => {
	const [poll] = await db.select().from(polls).where(eq(polls.id, params.pollId)).catch(() => []);
	if (!poll) return json({ error: 'not_found' }, { status: 404 });

	const limitParam = Math.min(Number(url.searchParams.get('limit') ?? 20), 50);
	const before = url.searchParams.get('before');

	const whereClause = before
		? and(eq(comments.pollId, params.pollId), lt(comments.createdAt, new Date(before)))
		: eq(comments.pollId, params.pollId);

	const rows = await db
		.select({
			id: comments.id,
			body: comments.body,
			createdAt: comments.createdAt,
		})
		.from(comments)
		.where(whereClause)
		.orderBy(desc(comments.createdAt))
		.limit(limitParam + 1);

	const hasMore = rows.length > limitParam;
	return json({ comments: rows.slice(0, limitParam), hasMore });
};

export const POST: RequestHandler = async ({ params, request }) => {
	const [poll] = await db.select().from(polls).where(eq(polls.id, params.pollId)).catch(() => []);
	if (!poll) return json({ error: 'not_found' }, { status: 404 });
	if (!poll.allowComments) return json({ error: 'comments_disabled' }, { status: 403 });

	if (!checkRateLimit(getClientIp(request), 'comment')) {
		return json({ error: 'rate_limit_exceeded' }, { status: 429, headers: { 'Retry-After': '60' } });
	}

	const body = await request.json();
	const { body: commentBody, voterTokenHash } = body;

	if (!commentBody || typeof commentBody !== 'string' || commentBody.length > 280) {
		return json({ error: 'validation_error', message: 'body must be ≤ 280 characters' }, { status: 400 });
	}
	if (!voterTokenHash || !/^[0-9a-f]{64}$/i.test(voterTokenHash)) {
		return json({ error: 'validation_error', message: 'Invalid voter token hash' }, { status: 400 });
	}

	const [inserted] = await db
		.insert(comments)
		.values({ pollId: params.pollId, voterTokenHash, body: commentBody.trim() })
		.onConflictDoNothing()
		.returning({ id: comments.id, createdAt: comments.createdAt });

	if (!inserted) {
		// Conflict — voter already commented on this poll (unique index)
		return json({ id: null, createdAt: null }, { status: 201 });
	}

	return json({ id: inserted.id, createdAt: inserted.createdAt }, { status: 201 });
};
