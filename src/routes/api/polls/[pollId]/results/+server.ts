import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { polls, questions, options, votes } from '$lib/server/schema';
import { eq, sql } from 'drizzle-orm';

export const GET: RequestHandler = async ({ params }) => {
	const [poll] = await db.select().from(polls).where(eq(polls.id, params.pollId));
	if (!poll) return json({ error: 'not_found' }, { status: 404 });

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
		.groupBy(
			questions.id,
			questions.text,
			questions.orderIndex,
			options.id,
			options.text,
			options.orderIndex
		)
		.orderBy(questions.orderIndex, options.orderIndex);

	// Group by question
	const questionMap = new Map<
		string,
		{ questionId: string; questionText: string; questionOrder: number; totalVotes: number; options: { optionId: string; text: string; count: number }[] }
	>();

	for (const row of rows) {
		if (!questionMap.has(row.questionId)) {
			questionMap.set(row.questionId, {
				questionId: row.questionId,
				questionText: row.questionText,
				questionOrder: row.questionOrder,
				totalVotes: 0,
				options: [],
			});
		}
		const q = questionMap.get(row.questionId)!;
		q.options.push({ optionId: row.optionId, text: row.optionText, count: row.voteCount });
		q.totalVotes += row.voteCount;
	}

	return json(
		{ questions: Array.from(questionMap.values()) },
		{ headers: { 'Cache-Control': 'no-store' } }
	);
};
