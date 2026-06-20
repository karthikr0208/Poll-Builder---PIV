import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { polls, questions, options } from '$lib/server/schema';
import { eq, inArray } from 'drizzle-orm';

export const load: PageServerLoad = async ({ params }) => {
	// Catch UUID parse errors from Postgres (invalid format → 404)
	const pollRows = await db.select().from(polls).where(eq(polls.id, params.pollId)).catch(() => []);
	if (!pollRows.length) throw error(404, 'Poll not found');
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

	return {
		poll: {
			id: poll.id,
			title: poll.title,
			brandColor: poll.brandColor,
			status: poll.status,
			activeQuestionIndex: poll.activeQuestionIndex,
			allowComments: poll.allowComments,
			expiresAt: poll.expiresAt?.toISOString() ?? null,
			maxVotes: poll.maxVotes,
		},
		questions: questionsWithOptions,
	};
};
