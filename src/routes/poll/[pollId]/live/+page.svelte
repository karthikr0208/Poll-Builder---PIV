<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { page } from '$app/stores';
	import LiveChart from '$lib/components/LiveChart.svelte';
	import QrCode from '$lib/components/QrCode.svelte';

	let { data } = $props();

	let activeQuestionIndex = $state(data.poll.activeQuestionIndex);
	let counts = $state<Record<string, number>>({});
	let total = $state(0);
	let statusOverride = $state<string | null>(null);
	let confirmClose = $state(false);
	let advancing = $state(false);
	let voterUrl = $state('');

	let activeQuestion = $derived(data.questions[activeQuestionIndex]);
	let pollStatus = $derived(statusOverride ?? data.poll.status);
	let adminToken = $derived($page.url.searchParams.get('admin'));
	let isAdmin = $derived(!!adminToken);
	let isLastQuestion = $derived(activeQuestionIndex >= data.questions.length - 1);
	let isFirstQuestion = $derived(activeQuestionIndex <= 0);

	let eventSource: EventSource | null = null;

	function startSSE() {
		if (eventSource) return;
		eventSource = new EventSource(`/api/polls/${data.poll.id}/stream`);
		eventSource.onmessage = (e) => {
			const msg = JSON.parse(e.data);
			if (msg.type === 'connected' || (msg.type === 'vote-update' && msg.questionId === activeQuestion?.id)) {
				counts = msg.counts ?? {};
				total = msg.total ?? 0;
			} else if (msg.type === 'question-advanced') {
				activeQuestionIndex = msg.activeQuestionIndex;
				counts = msg.counts ?? {};
				total = msg.total ?? 0;
			} else if (msg.type === 'poll-closed') {
				statusOverride = 'closed';
			}
		};
	}

	onMount(() => {
		voterUrl = `${window.location.origin}/poll/${data.poll.id}`;
		startSSE();
	});

	onDestroy(() => {
		eventSource?.close();
	});

	async function advanceQuestion(direction: 'next' | 'prev' = 'next') {
		if (!adminToken || advancing) return;
		advancing = true;
		try {
			await fetch(`/api/polls/${data.poll.id}/active-question?token=${adminToken}&direction=${direction}`, {
				method: 'PATCH',
			});
		} finally {
			advancing = false;
		}
	}

	async function closePoll() {
		if (!adminToken) return;
		await fetch(`/api/polls/${data.poll.id}/close?token=${adminToken}`, { method: 'POST' });
		statusOverride = 'closed';
		confirmClose = false;
	}
</script>

<div
	class="min-h-screen bg-gray-950 text-white flex flex-col p-6"
	style="--brand: {data.poll.brandColor}"
>
	<!-- Top bar -->
	<div class="flex items-center justify-between mb-6">
		<h1 class="text-xl font-bold truncate">{data.poll.title}</h1>
		<span class="text-sm text-gray-400 shrink-0 ml-4">
			Question {activeQuestionIndex + 1} of {data.questions.length}
		</span>
	</div>

	{#if pollStatus === 'closed'}
		<!-- Poll closed overlay -->
		<div class="flex flex-1 flex-col items-center justify-center text-center space-y-4">
			<p class="text-4xl font-bold">Poll Closed</p>
			<a
				href="/poll/{data.poll.id}/results"
				class="text-lg text-blue-400 underline hover:text-blue-300"
			>
				View results →
			</a>
		</div>
	{:else}
		<!-- Main content -->
		<div class="flex-1 flex flex-col justify-center max-w-4xl mx-auto w-full">
			<p class="text-3xl font-bold mb-8">{activeQuestion?.text ?? 'Loading…'}</p>
			{#if activeQuestion}
				<LiveChart
					options={activeQuestion.options}
					{counts}
					brandColor={data.poll.brandColor ?? '#6366f1'}
				/>
			{/if}
		</div>

		<!-- Bottom bar -->
		<div class="flex items-end justify-between mt-6">
			<div class="flex flex-col gap-2">
				<span class="inline-flex items-center rounded-full bg-white/10 px-4 py-1.5 text-sm font-medium">
					{total} {total === 1 ? 'vote' : 'votes'}
				</span>

				{#if isAdmin && pollStatus === 'open'}
					<div class="flex items-center gap-3 mt-2">
						<button
							type="button"
							onclick={() => advanceQuestion('prev')}
							disabled={isFirstQuestion || advancing}
							class="rounded-lg bg-white/15 px-5 py-2 font-semibold text-sm hover:bg-white/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
						>
							← Prev
						</button>
						<button
							type="button"
							onclick={() => advanceQuestion('next')}
							disabled={isLastQuestion || advancing}
							class="rounded-lg bg-white/15 px-5 py-2 font-semibold text-sm hover:bg-white/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
						>
							{advancing ? 'Advancing…' : 'Next Question →'}
						</button>

						{#if confirmClose}
							<span class="text-sm text-gray-300">Close poll?</span>
							<button
								type="button"
								onclick={closePoll}
								class="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold hover:bg-red-500 transition-colors"
							>
								Yes, close
							</button>
							<button
								type="button"
								onclick={() => (confirmClose = false)}
								class="rounded-lg bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/20 transition-colors"
							>
								Cancel
							</button>
						{:else}
							<button
								type="button"
								onclick={() => (confirmClose = true)}
								class="rounded-lg bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/20 transition-colors"
							>
								Close Poll
							</button>
						{/if}
					</div>
				{/if}
			</div>

			{#if voterUrl}
				<div class="flex flex-col items-center gap-2">
					<span class="text-xs text-gray-400">Scan to vote</span>
					<div class="rounded-lg bg-white p-2">
						<QrCode url={voterUrl} size={140} />
					</div>
				</div>
			{/if}
		</div>
	{/if}
</div>
