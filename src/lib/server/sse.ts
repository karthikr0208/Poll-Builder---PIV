const clients = new Map<string, Set<ReadableStreamDefaultController>>();

export function subscribe(
	pollId: string,
	ctrl: ReadableStreamDefaultController
): () => void {
	if (!clients.has(pollId)) clients.set(pollId, new Set());
	clients.get(pollId)!.add(ctrl);
	return () => {
		clients.get(pollId)?.delete(ctrl);
		if (clients.get(pollId)?.size === 0) clients.delete(pollId);
	};
}

export function broadcast(pollId: string, data: unknown): void {
	const set = clients.get(pollId);
	if (!set) return;
	const encoded = `data: ${JSON.stringify(data)}\n\n`;
	for (const ctrl of set) {
		try {
			ctrl.enqueue(encoded);
		} catch {
			set.delete(ctrl);
		}
	}
}

export function getClientCount(pollId: string): number {
	return clients.get(pollId)?.size ?? 0;
}

export function getTotalClientCount(): number {
	let total = 0;
	for (const set of clients.values()) total += set.size;
	return total;
}
