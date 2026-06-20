import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { polls, questions, options, votes, comments } from '$lib/server/schema';
import { eq, desc, sql } from 'drizzle-orm';

export const load: PageServerLoad = async ({ params }) => {
	const pollRows = await db.select().from(polls).where(eq(polls.id, params.pollId)).catch(() => []);
	if (!pollRows.length) throw error(404, 'Poll not found');
	const poll = pollRows[0];

	// Fetch vote counts per option
	const rows = await db
		.select({
			questionId: questions.id,
			questionText: questions.text,
			questionOrder: questions.orderIndex,
			optionId: options.id,
			optionText: options.text,
			optionOrder: options.orderIndex,
			voteCount: sql<number>`cast(count(${votes.id}) as int)`,
		})
		.from(questions)
		.innerJoin(options, eq(options.questionId, questions.id))
		.leftJoin(votes, eq(votes.optionId, options.id))
		.where(eq(questions.pollId, params.pollId))
		.groupBy(questions.id, questions.text, questions.orderIndex, options.id, options.text, options.orderIndex)
		.orderBy(questions.orderIndex, options.orderIndex);

	const questionMap = new Map<string, {
		id: string;
		text: string;
		options: { id: string; text: string; count: number }[];
	}>();

	for (const row of rows) {
		if (!questionMap.has(row.questionId)) {
			questionMap.set(row.questionId, { id: row.questionId, text: row.questionText, options: [] });
		}
		questionMap.get(row.questionId)!.options.push({ id: row.optionId, text: row.optionText, count: row.voteCount });
	}

	const questionsData = Array.from(questionMap.values());

	// Fetch first page of comments if allowed
	const initialComments = poll.allowComments
		? await db
				.select({ id: comments.id, body: comments.body, createdAt: comments.createdAt })
				.from(comments)
				.where(eq(comments.pollId, params.pollId))
				.orderBy(desc(comments.createdAt))
				.limit(21)
		: [];

	const hasMoreComments = initialComments.length > 20;

	return {
		poll: {
			id: poll.id,
			title: poll.title,
			brandColor: poll.brandColor ?? '#6366f1',
			status: poll.status,
			allowComments: poll.allowComments,
		},
		questions: questionsData,
		comments: initialComments.slice(0, 20),
		hasMoreComments,
	};
};
