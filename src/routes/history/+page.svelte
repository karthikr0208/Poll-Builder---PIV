<script lang="ts">
	import { onMount } from 'svelte';

	interface HistoryEntry {
		pollId: string;
		pollTitle: string;
		votedAt: string;
		questionCount: number;
	}

	let history = $state<HistoryEntry[]>([]);

	onMount(() => {
		try {
			let entries: HistoryEntry[] = JSON.parse(localStorage.getItem('piv_vote_history') ?? '[]');
			entries.sort((a, b) => new Date(b.votedAt).getTime() - new Date(a.votedAt).getTime());
			if (entries.length > 100) {
				entries = entries.slice(0, 100);
				localStorage.setItem('piv_vote_history', JSON.stringify(entries));
			}
			history = entries;
		} catch {
			history = [];
		}
	});

	function clearHistory() {
		if (!window.confirm('Clear all vote history from this device?')) return;
		localStorage.removeItem('piv_vote_history');
		history = [];
	}

	function formatDate(iso: string): string {
		return new Date(iso).toLocaleString();
	}
</script>

<div class="mx-auto max-w-lg px-4 py-10 space-y-6">
	<div class="flex items-center justify-between">
		<h1 class="text-2xl font-bold">Vote History</h1>
		{#if history.length > 0}
			<button
				type="button"
				onclick={clearHistory}
				class="text-sm text-destructive hover:underline"
			>
				Clear History
			</button>
		{/if}
	</div>

	{#if history.length === 0}
		<p class="text-muted-foreground text-sm">No vote history on this device.</p>
	{:else}
		<div class="space-y-3">
			{#each history as entry (entry.pollId + entry.votedAt)}
				<div class="rounded-lg border border-border p-4 space-y-1">
					<p class="font-semibold">{entry.pollTitle}</p>
					<p class="text-xs text-muted-foreground">
						{entry.questionCount} question{entry.questionCount === 1 ? '' : 's'} · {formatDate(entry.votedAt)}
					</p>
					<a
						href="/poll/{entry.pollId}/results"
						class="text-xs text-primary underline"
					>
						View results →
					</a>
				</div>
			{/each}
		</div>
	{/if}
</div>
