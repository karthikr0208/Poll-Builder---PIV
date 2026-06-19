import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { polls, questions, options } from '$lib/server/schema';
import { eq } from 'drizzle-orm';
import { generateAdminSecret, createAdminToken } from '$lib/server/auth';
import { PUBLIC_BASE_URL } from '$env/static/public';

export const POST: RequestHandler = async ({ request }) => {
	const body = await request.json();

	// Validate
	if (!body.title || typeof body.title !== 'string' || body.title.trim().length === 0) {
		return json({ error: 'validation_error', message: 'Title is required' }, { status: 400 });
	}
	if (body.title.length > 200) {
		return json({ error: 'validation_error', message: 'Title must be 200 characters or fewer' }, { status: 400 });
	}
	if (!Array.isArray(body.questions) || body.questions.length === 0) {
		return json({ error: 'validation_error', message: 'At least one question is required' }, { status: 400 });
	}
	for (const q of body.questions) {
		if (!q.text || typeof q.text !== 'string' || q.text.trim().length === 0) {
			return json({ error: 'validation_error', message: 'Each question must have text' }, { status: 400 });
		}
		if (!Array.isArray(q.options) || q.options.filter((o: { text: string }) => o.text?.trim()).length < 2) {
			return json({ error: 'validation_error', message: 'Each question must have at least 2 options' }, { status: 400 });
		}
		for (const opt of q.options) {
			if (opt.text && opt.text.length > 100) {
				return json({ error: 'validation_error', message: 'Option text must be 100 characters or fewer' }, { status: 400 });
			}
		}
	}

	const adminSecret = generateAdminSecret();

	const [poll] = await db.insert(polls).values({
		title: body.title.trim(),
		adminSecret,
		brandColor: body.brandColor ?? '#6366f1',
		allowComments: body.allowComments ?? true,
		expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
		maxVotes: body.maxVotes ?? null,
	}).returning();

	try {
		for (const [qi, q] of body.questions.entries()) {
			const [question] = await db.insert(questions).values({
				pollId: poll.id,
				text: q.text.trim(),
				allowMulti: q.allowMulti ?? false,
				orderIndex: qi,
			}).returning();
			for (const [oi, opt] of q.options.entries()) {
				if (!opt.text?.trim()) continue;
				await db.insert(options).values({
					questionId: question.id,
					text: opt.text.trim(),
					orderIndex: oi,
				});
			}
		}
	} catch {
		await db.delete(polls).where(eq(polls.id, poll.id));
		return json({ error: 'creation_failed' }, { status: 500 });
	}

	const adminToken = createAdminToken(poll.id, adminSecret);
	const base = PUBLIC_BASE_URL || '';

	return json({
		pollId: poll.id,
		adminToken,
		voterUrl: `${base}/poll/${poll.id}`,
		adminUrl: `${base}/poll/${poll.id}/admin?token=${adminToken}`,
	}, { status: 201 });
};
