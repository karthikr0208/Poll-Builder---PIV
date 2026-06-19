import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { polls, questions, votes } from '$lib/server/schema';
import { eq, sql } from 'drizzle-orm';
import { verifyAdminToken } from '$lib/server/auth';
import { broadcast } from '$lib/server/sse';

export const PATCH: RequestHandler = async ({ params, url }) => {
	const [poll] = await db.select().from(polls).where(eq(polls.id, params.pollId));
	if (!poll) return json({ error: 'not_found' }, { status: 404 });

	const token = url.searchParams.get('token');
	if (!verifyAdminToken(params.pollId, token, poll.adminSecret)) {
		return json({ error: 'unauthorized' }, { status: 401 });
	}

	const questionRows = await db
		.select()
		.from(questions)
		.where(eq(questions.pollId, params.pollId))
		.orderBy(questions.orderIndex);

	const direction = url.searchParams.get('direction') ?? 'next';
	const newIndex = direction === 'prev'
		? poll.activeQuestionIndex - 1
		: poll.activeQuestionIndex + 1;

	if (newIndex < 0 || newIndex >= questionRows.length) {
		return json({ error: 'out_of_range' }, { status: 409 });
	}

	await db.update(polls).set({ activeQuestionIndex: newIndex }).where(eq(polls.id, params.pollId));

	const newQuestion = questionRows[newIndex];
	const countRows = await db
		.select({
			optionId: votes.optionId,
			count: sql<number>`cast(count(*) as int)`,
		})
		.from(votes)
		.where(eq(votes.questionId, newQuestion.id))
		.groupBy(votes.optionId);

	const counts = Object.fromEntries(countRows.map((r) => [r.optionId, r.count]));
	const total = Object.values(counts).reduce((s: number, n: number) => s + n, 0);

	broadcast(params.pollId, {
		type: 'question-advanced',
		activeQuestionIndex: newIndex,
		questionId: newQuestion.id,
		counts,
		total,
	});

	return json({ activeQuestionIndex: newIndex });
};
