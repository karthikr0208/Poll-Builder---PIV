import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { polls, questions, options } from '$lib/server/schema';
import { eq, inArray } from 'drizzle-orm';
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
