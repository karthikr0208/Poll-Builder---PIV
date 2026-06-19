<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import * as Card from '$lib/components/ui/card';
	import * as Dialog from '$lib/components/ui/dialog';
	import QrCode from '$lib/components/QrCode.svelte';

	let { data } = $props();

	let statusOverride = $state<string | null>(null);
	let pollStatus = $derived(statusOverride ?? data.poll.status);
	let deleting = $state(false);
	let closing = $state(false);
	let showDeleteConfirm = $state(false);
	let copied = $state<string | null>(null);

	type OptionResult = { optionId: string; text: string; count: number };
	type QuestionResult = {
		questionId: string;
		questionText: string;
		totalVotes: number;
		options: OptionResult[];
	};
	let results = $state<QuestionResult[]>([]);

	let voterUrl = $state('');
	let adminUrl = $state('');
	let liveUrl = $state('');

	onMount(async () => {
		voterUrl = `${window.location.origin}/poll/${data.poll.id}`;
		adminUrl = `${window.location.origin}/poll/${data.poll.id}/admin?token=${data.adminToken}`;
		liveUrl = `${window.location.origin}/poll/${data.poll.id}/live?admin=${data.adminToken}`;
		await loadResults();
	});

	async function loadResults() {
		const res = await fetch(`/api/polls/${data.poll.id}/results`);
		if (res.ok) {
			const body = await res.json();
			results = body.questions;
		}
	}

	async function copyUrl(type: 'voter' | 'admin') {
		const url = type === 'voter' ? voterUrl : adminUrl;
		await navigator.clipboard.writeText(url);
		copied = type;
		setTimeout(() => (copied = null), 2000);
	}

	async function closePoll() {
		closing = true;
		try {
			const res = await fetch(`/api/polls/${data.poll.id}/close?token=${data.adminToken}`, {
				method: 'POST'
			});
			if (res.ok) statusOverride = 'closed';
		} finally {
			closing = false;
		}
	}

	async function deletePoll() {
		deleting = true;
		try {
			await fetch(`/api/polls/${data.poll.id}?token=${data.adminToken}`, { method: 'DELETE' });
			goto('/');
		} finally {
			deleting = false;
			showDeleteConfirm = false;
		}
	}
</script>

<div class="mx-auto max-w-2xl px-4 py-10 space-y-8">
	<!-- Header -->
	<div class="flex items-center justify-between gap-4 flex-wrap">
		<h1 class="text-2xl font-bold">{data.poll.title}</h1>
		<Badge variant={pollStatus === 'open' ? 'default' : 'destructive'}>
			{pollStatus === 'open' ? 'Open' : 'Closed'}
		</Badge>
	</div>

	<!-- Share links -->
	<Card.Root>
		<Card.Header>
			<Card.Title>Share</Card.Title>
		</Card.Header>
		<Card.Content class="space-y-3">
			<div class="flex items-center gap-2">
				<span class="text-sm text-muted-foreground flex-1 truncate">{voterUrl || '…'}</span>
				<Button variant="outline" size="sm" onclick={() => copyUrl('voter')}>
					{copied === 'voter' ? 'Copied!' : 'Copy voter link'}
				</Button>
			</div>
			<div class="flex items-center gap-2">
				<span class="text-sm text-muted-foreground flex-1 truncate">{adminUrl || '…'}</span>
				<Button variant="outline" size="sm" onclick={() => copyUrl('admin')}>
					{copied === 'admin' ? 'Copied!' : 'Copy admin link'}
				</Button>
			</div>
			<Button
				variant="outline"
				onclick={() => window.open(liveUrl, '_blank')}
				disabled={!liveUrl}
			>
				Open Live View →
			</Button>
		</Card.Content>
	</Card.Root>

	<!-- QR Code -->
	<Card.Root>
		<Card.Header><Card.Title>QR Code</Card.Title></Card.Header>
		<Card.Content class="flex justify-center py-4">
			{#if voterUrl}
				<QrCode url={voterUrl} size={180} />
			{/if}
		</Card.Content>
	</Card.Root>

	<!-- Results per question -->
	<div class="space-y-4">
		<h2 class="text-lg font-semibold">Results</h2>
		{#if results.length === 0}
			<p class="text-sm text-muted-foreground">No votes yet.</p>
		{/if}
		{#each results as q (q.questionId)}
			<Card.Root>
				<Card.Header>
					<Card.Title class="text-base">{q.questionText}</Card.Title>
					<Card.Description>{q.totalVotes} vote{q.totalVotes === 1 ? '' : 's'}</Card.Description>
				</Card.Header>
				<Card.Content class="space-y-2">
					{#each q.options as opt (opt.optionId)}
						<div class="flex items-center justify-between text-sm">
							<span>{opt.text}</span>
							<span class="font-mono font-semibold">{opt.count}</span>
						</div>
					{/each}
				</Card.Content>
			</Card.Root>
		{/each}
	</div>

	<!-- Actions -->
	<div class="flex flex-wrap gap-3">
		<Button variant="outline" onclick={loadResults}>Refresh Results</Button>
		<Button
			variant="outline"
			onclick={closePoll}
			disabled={pollStatus !== 'open' || closing}
		>
			{closing ? 'Closing…' : 'Close Poll'}
		</Button>
		<Button
			variant="destructive"
			onclick={() => (showDeleteConfirm = true)}
			disabled={deleting}
		>
			Delete Poll
		</Button>
	</div>
</div>

<!-- Delete confirmation dialog -->
<Dialog.Root bind:open={showDeleteConfirm}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>Delete poll?</Dialog.Title>
			<Dialog.Description>
				This will permanently delete "{data.poll.title}" and all its votes. This cannot be undone.
			</Dialog.Description>
		</Dialog.Header>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (showDeleteConfirm = false)}>Cancel</Button>
			<Button variant="destructive" onclick={deletePoll} disabled={deleting}>
				{deleting ? 'Deleting…' : 'Yes, delete'}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
