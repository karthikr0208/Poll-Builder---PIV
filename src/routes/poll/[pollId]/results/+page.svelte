<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import LiveChart from '$lib/components/LiveChart.svelte';

	let { data } = $props();

	// counts keyed by questionId → { optionId: count }
	let counts = $state<Record<string, Record<string, number>>>(
		Object.fromEntries(
			data.questions.map((q) => [
				q.id,
				Object.fromEntries(q.options.map((o) => [o.id, o.count])),
			])
		)
	);

	let commentsList = $state(data.comments);
	let hasMore = $state(data.hasMoreComments);
	let loadingMore = $state(false);
	let copied = $state(false);

	let eventSource: EventSource | null = null;

	function startSSE() {
		if (data.poll.status !== 'open') return;
		eventSource = new EventSource(`/api/polls/${data.poll.id}/stream`);
		eventSource.onmessage = (e) => {
			const msg = JSON.parse(e.data);
			if (msg.type === 'vote-update' && msg.questionId) {
				counts = { ...counts, [msg.questionId]: msg.counts ?? {} };
			} else if (msg.type === 'poll-closed') {
				eventSource?.close();
				eventSource = null;
			}
		};
	}

	onMount(() => {
		startSSE();
	});

	onDestroy(() => {
		eventSource?.close();
	});

	async function loadMore() {
		if (!commentsList.length) return;
		loadingMore = true;
		try {
			const oldest = commentsList[commentsList.length - 1].createdAt;
			const res = await fetch(
				`/api/polls/${data.poll.id}/comments?limit=20&before=${encodeURIComponent(oldest instanceof Date ? oldest.toISOString() : String(oldest))}`
			);
			if (res.ok) {
				const body = await res.json();
				commentsList = [...commentsList, ...body.comments];
				hasMore = body.hasMore;
			}
		} finally {
			loadingMore = false;
		}
	}

	async function shareResults() {
		const url = window.location.href;
		try {
			await navigator.clipboard.writeText(url);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// Fallback: select URL from address bar
		}
	}
</script>

<div class="min-h-screen p-6" style="--brand: {data.poll.brandColor}">
	<div class="mx-auto max-w-2xl space-y-8">
		<div class="flex items-center justify-between gap-4 flex-wrap">
			<h1 class="text-2xl font-bold">{data.poll.title}</h1>
			<button
				type="button"
				onclick={shareResults}
				class="rounded-lg border border-border px-4 py-2 text-sm hover:bg-muted transition-colors"
			>
				{copied ? 'Copied!' : 'Share Results'}
			</button>
		</div>

		{#if data.poll.status === 'closed'}
			<p class="text-sm text-muted-foreground">This poll is closed. Showing final results.</p>
		{/if}

		<!-- Charts per question -->
		{#each data.questions as q (q.id)}
			<div class="space-y-2">
				<h2 class="text-lg font-semibold">{q.text}</h2>
				<div class="rounded-lg bg-gray-950 p-4">
					<LiveChart
						options={q.options}
						counts={counts[q.id] ?? {}}
						brandColor={data.poll.brandColor}
					/>
				</div>
			</div>
		{/each}

		<!-- Comments feed -->
		{#if data.poll.allowComments}
			<div class="space-y-4">
				<h2 class="text-lg font-semibold">Comments</h2>
				{#if commentsList.length === 0}
					<p class="text-sm text-muted-foreground">No comments yet.</p>
				{:else}
					<div class="space-y-2 max-h-96 overflow-y-auto">
						{#each commentsList as c (c.id)}
							<div class="rounded-lg border border-border p-3">
								<p class="text-sm">{c.body}</p>
								<p class="text-xs text-muted-foreground mt-1">
									{new Date(c.createdAt instanceof Date ? c.createdAt : String(c.createdAt)).toLocaleString()}
								</p>
							</div>
						{/each}
					</div>
					{#if hasMore}
						<button
							type="button"
							onclick={loadMore}
							disabled={loadingMore}
							class="text-sm text-primary underline disabled:opacity-50"
						>
							{loadingMore ? 'Loading…' : 'Load more'}
						</button>
					{/if}
				{/if}
			</div>
		{/if}
	</div>
</div>
