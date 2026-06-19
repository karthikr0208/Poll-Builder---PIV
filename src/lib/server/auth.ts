import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';

if (!process.env.APP_SECRET) {
	throw new Error('APP_SECRET environment variable is not set');
}

export function generateAdminSecret(): string {
	return randomBytes(32).toString('hex');
}

export function createAdminToken(pollId: string, adminSecret: string): string {
	return createHmac('sha256', process.env.APP_SECRET!)
		.update(pollId + adminSecret)
		.digest('base64url');
}

export function verifyAdminToken(
	pollId: string,
	token: string | null,
	adminSecret: string
): boolean {
	if (!token) return false;
	const expected = createAdminToken(pollId, adminSecret);
	try {
		return timingSafeEqual(
			Buffer.from(token, 'base64url'),
			Buffer.from(expected, 'base64url')
		);
	} catch {
		return false;
	}
}
