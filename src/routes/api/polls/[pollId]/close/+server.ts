import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { polls } from '$lib/server/schema';
import { eq } from 'drizzle-orm';
import { verifyAdminToken } from '$lib/server/auth';
import { broadcast } from '$lib/server/sse';

export const POST: RequestHandler = async ({ params, url }) => {
	const [poll] = await db.select().from(polls).where(eq(polls.id, params.pollId));
	if (!poll) return json({ error: 'not_found' }, { status: 404 });

	const token = url.searchParams.get('token');
	if (!verifyAdminToken(params.pollId, token, poll.adminSecret)) {
		return json({ error: 'unauthorized' }, { status: 401 });
	}

	await db.update(polls).set({ status: 'closed' }).where(eq(polls.id, params.pollId));
	broadcast(params.pollId, { type: 'poll-closed' });

	return json({ status: 'closed' });
};
