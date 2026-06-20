import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { polls, questions, options, votes } from '$lib/server/schema';
import { eq, inArray, count } from 'drizzle-orm';
import { verifyAdminToken } from '$lib/server/auth';

export const GET: RequestHandler = async ({ params }) => {
	const pollRows = await db.select().from(polls).where(eq(polls.id, params.pollId)).catch(() => []);
	if (!pollRows.length) return json({ error: 'not_found' }, { status: 404 });
	const poll = pollRows[0];

	const questionRows = await db
		.select()
		.from(questions)
		.where(eq(questions.pollId, params.pollId))
		.orderBy(questions.orderIndex);

	const optionRows = questionRows.length
		? await db
				.select()
				.from(options)
				.where(inArray(options.questionId, questionRows.map((q) => q.id)))
				.orderBy(options.orderIndex)
		: [];

	const questionsWithOptions = questionRows.map((q) => ({
		id: q.id,
		text: q.text,
		allowMulti: q.allowMulti,
		orderIndex: q.orderIndex,
		options: optionRows
			.filter((o) => o.questionId === q.id)
			.map((o) => ({ id: o.id, text: o.text, orderIndex: o.orderIndex })),
	}));

	return json({
		id: poll.id,
		title: poll.title,
		brandColor: poll.brandColor,
		status: poll.status,
		activeQuestionIndex: poll.activeQuestionIndex,
		allowComments: poll.allowComments,
		expiresAt: poll.expiresAt?.toISOString() ?? null,
		questions: questionsWithOptions,
	});
};

export const DELETE: RequestHandler = async ({ params, url }) => {
	const pollRows = await db.select().from(polls).where(eq(polls.id, params.pollId)).catch(() => []);
	if (!pollRows.length) return json({ error: 'not_found' }, { status: 404 });
	const poll = pollRows[0];

	const token = url.searchParams.get('token');
	if (!verifyAdminToken(params.pollId, token, poll.adminSecret)) {
		return json({ error: 'unauthorized' }, { status: 401 });
	}

	await db.delete(polls).where(eq(polls.id, params.pollId));
	return new Response(null, { status: 204 });
};

export const PATCH: RequestHandler = async ({ params, url, request }) => {
	const pollRows = await db.select().from(polls).where(eq(polls.id, params.pollId)).catch(() => []);
	if (!pollRows.length) return json({ error: 'not_found' }, { status: 404 });
	const poll = pollRows[0];

	const token = url.searchParams.get('token');
	if (!verifyAdminToken(params.pollId, token, poll.adminSecret)) {
		return json({ error: 'unauthorized' }, { status: 401 });
	}

	const body = await request.json();
	const { title, brandColor, allowComments, expiresAt, maxVotes, newQuestions, newOptions, deleteOptionIds } = body;

	// Build partial update for polls table
	const pollUpdate: Record<string, unknown> = {};
	if (title !== undefined) pollUpdate.title = title;
	if (brandColor !== undefined) pollUpdate.brandColor = brandColor;
	if (allowComments !== undefined) pollUpdate.allowComments = allowComments;
	if (expiresAt !== undefined) pollUpdate.expiresAt = expiresAt ? new Date(expiresAt) : null;
	if (maxVotes !== undefined) pollUpdate.maxVotes = maxVotes ?? null;

	if (Object.keys(pollUpdate).length > 0) {
		await db.update(polls).set(pollUpdate).where(eq(polls.id, params.pollId));
	}

	// Add new top-level questions
	if (Array.isArray(newQuestions)) {
		for (const q of newQuestions) {
			if (!q.text?.trim() || !Array.isArray(q.options) || q.options.filter((o: { text: string }) => o.text?.trim()).length < 2) {
				return json({ error: 'validation_error', message: 'Each new question needs text and ≥2 options' }, { status: 400 });
			}
			const existingQs = await db.select().from(questions).where(eq(questions.pollId, params.pollId));
			const orderIndex = existingQs.length;
			const [newQ] = await db.insert(questions).values({ pollId: params.pollId, text: q.text.trim(), allowMulti: q.allowMulti ?? false, orderIndex }).returning();
			const validOpts = q.options.filter((o: { text: string }) => o.text?.trim());
			await db.insert(options).values(validOpts.map((o: { text: string }, i: number) => ({ questionId: newQ.id, text: o.text.trim(), orderIndex: i })));
		}
	}

	// Add new options to existing questions
	if (Array.isArray(newOptions)) {
		for (const item of newOptions) {
			const [q] = await db.select().from(questions).where(eq(questions.id, item.questionId));
			if (!q || q.pollId !== params.pollId) return json({ error: 'not_found' }, { status: 404 });
			const existingOpts = await db.select().from(options).where(eq(options.questionId, item.questionId));
			const orderIndex = existingOpts.length;
			await db.insert(options).values({ questionId: item.questionId, text: item.text.trim(), orderIndex });
		}
	}

	// Delete options with zero votes
	if (Array.isArray(deleteOptionIds)) {
		for (const optId of deleteOptionIds) {
			const [opt] = await db.select().from(options).where(eq(options.id, optId));
			if (!opt) continue;
			const [q] = await db.select().from(questions).where(eq(questions.id, opt.questionId));
			if (!q || q.pollId !== params.pollId) return json({ error: 'not_found' }, { status: 404 });
			const [{ value: voteCount }] = await db.select({ value: count() }).from(votes).where(eq(votes.optionId, optId));
			if (voteCount > 0) return json({ error: 'has_votes', message: 'Cannot delete an option that has votes' }, { status: 409 });
			await db.delete(options).where(eq(options.id, optId));
		}
	}

	const [updated] = await db.select().from(polls).where(eq(polls.id, params.pollId));
	return json({
		id: updated.id,
		title: updated.title,
		brandColor: updated.brandColor,
		status: updated.status,
		allowComments: updated.allowComments,
		expiresAt: updated.expiresAt?.toISOString() ?? null,
		maxVotes: updated.maxVotes,
	});
};
