import { json } from '@sveltejs/kit';
import { getTotalClientCount } from '$lib/server/sse';

export const GET = () => json({ status: 'ok', sseClients: getTotalClientCount() });
