import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { polls, questions, options, votes } from '$lib/server/schema';
import { eq, sql } from 'drizzle-orm';
import { subscribe } from '$lib/server/sse';

export const GET: RequestHandler = async ({ params, request }) => {
	const [poll] = await db.select().from(polls).where(eq(polls.id, params.pollId)).catch(() => []);
	if (!poll) return new Response('Not Found', { status: 404 });

	// Fetch initial vote counts for the active question
	const activeRows = await db
		.select({
			questionId: questions.id,
			optionId: options.id,
			voteCount: sql<number>`cast(count(${votes.id}) as int)`,
		})
		.from(questions)
		.innerJoin(options, eq(options.questionId, questions.id))
		.leftJoin(votes, eq(votes.optionId, options.id))
		.where(eq(questions.pollId, params.pollId))
		.groupBy(questions.id, options.id)
		.orderBy(questions.orderIndex, options.orderIndex);

	const questionRows = await db
		.select()
		.from(questions)
		.where(eq(questions.pollId, params.pollId))
		.orderBy(questions.orderIndex);

	const activeQuestion = questionRows[poll.activeQuestionIndex];
	const activeQuestionId = activeQuestion?.id ?? null;

	const counts: Record<string, number> = {};
	let total = 0;
	for (const row of activeRows) {
		if (row.questionId === activeQuestionId) {
			counts[row.optionId] = row.voteCount;
			total += row.voteCount;
		}
	}

	const snapshot = { type: 'connected', activeQuestionIndex: poll.activeQuestionIndex, questionId: activeQuestionId, counts, total, pollStatus: poll.status };

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const stream = new ReadableStream<any>({
		start(controller) {
			controller.enqueue(`retry: 3000\n\n`);
			controller.enqueue(`data: ${JSON.stringify(snapshot)}\n\n`);

			const unsubscribe = subscribe(params.pollId, controller);

			const hb = setInterval(() => {
				try {
					controller.enqueue(':\n\n');
				} catch {
					clearInterval(hb);
				}
			}, 25000);

			request.signal.addEventListener('abort', () => {
				clearInterval(hb);
				unsubscribe();
			});
		},
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache',
			Connection: 'keep-alive',
		},
	});
};
