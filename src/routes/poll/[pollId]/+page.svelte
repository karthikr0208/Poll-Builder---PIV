<script lang="ts">
	import { onMount, onDestroy } from 'svelte';

	let { data } = $props();

	let selectedOptions = $state<string[]>([]);
	let voted = $state(false);
	let submitting = $state(false);
	let errorMsg = $state('');
	let statusOverride = $state<string | null>(null);
	let pollStatus = $derived(statusOverride ?? data.poll.status);
	let alreadyVoted = $state(false);
	let voterToken = $state('');
	let activeQuestionIndex = $state(data.poll.activeQuestionIndex);
	let eventSource: EventSource | null = null;

	let activeQuestion = $derived(data.questions[activeQuestionIndex]);
	let countdown = $state('');
	let total = $state(0);
	let countdownInterval: ReturnType<typeof setInterval> | null = null;
	let commentBody = $state('');
	let commentSent = $state(false);
	let commentError = $state('');

	onMount(() => {
		let token = localStorage.getItem('piv_voter_token');
		if (!token) {
			token = crypto.randomUUID();
			localStorage.setItem('piv_voter_token', token);
		}
		voterToken = token;

		// Check if already voted on the active question
		if (activeQuestion) {
			const voted_qs: string[] = JSON.parse(localStorage.getItem('piv_voted_questions') ?? '[]');
			if (voted_qs.includes(activeQuestion.id)) {
				alreadyVoted = true;
			}
		}

		// Start countdown if poll has an expiry
		if (data.poll.expiresAt) {
			const expiresAt = new Date(data.poll.expiresAt).getTime();
			function updateCountdown() {
				const diff = expiresAt - Date.now();
				if (diff <= 0) {
					countdown = '0:00';
					if (countdownInterval) clearInterval(countdownInterval);
					return;
				}
				const mins = Math.floor(diff / 60000);
				const secs = Math.floor((diff % 60000) / 1000);
				countdown = `${mins}:${secs.toString().padStart(2, '0')}`;
			}
			updateCountdown();
			countdownInterval = setInterval(updateCountdown, 1000);
		}

		// Always connect on mount so question-advanced events are never missed,
		// even when the voter hasn't voted yet or reloaded the page after voting.
		startSSE();
	});

	onDestroy(() => {
		eventSource?.close();
		if (countdownInterval) clearInterval(countdownInterval);
	});

	function applyQuestionChange(newIndex: number) {
		activeQuestionIndex = newIndex;
		selectedOptions = [];
		voted = false;
		const newQ = data.questions[newIndex];
		if (newQ) {
			const votedQs: string[] = JSON.parse(localStorage.getItem('piv_voted_questions') ?? '[]');
			alreadyVoted = votedQs.includes(newQ.id);
		}
	}

	function startSSE() {
		if (eventSource) return;
		eventSource = new EventSource(`/api/polls/${data.poll.id}/stream`);
		eventSource.onmessage = (e) => {
			const msg = JSON.parse(e.data);
			if (msg.type === 'question-advanced') {
				applyQuestionChange(msg.activeQuestionIndex);
			} else if (msg.type === 'connected') {
				// Sync on connect/reconnect — catches advances missed while disconnected
				if (msg.activeQuestionIndex !== activeQuestionIndex) {
					applyQuestionChange(msg.activeQuestionIndex);
				}
				if (msg.pollStatus === 'closed') {
					statusOverride = 'closed';
				}
				if (msg.total !== undefined) total = msg.total;
			} else if (msg.type === 'vote-update') {
				total = msg.total ?? total;
			} else if (msg.type === 'poll-closed') {
				statusOverride = 'closed';
			}
		};
	}

	function toggleOption(optionId: string) {
		if (activeQuestion?.allowMulti) {
			selectedOptions = selectedOptions.includes(optionId)
				? selectedOptions.filter((id) => id !== optionId)
				: [...selectedOptions, optionId];
		} else {
			selectedOptions = [optionId];
		}
	}

	async function hashToken(token: string): Promise<string> {
		const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
		return Array.from(new Uint8Array(buf))
			.map((b) => b.toString(16).padStart(2, '0'))
			.join('');
	}

	async function submitComment() {
		commentError = '';
		const hash = await hashToken(voterToken);
		const res = await fetch(`/api/polls/${data.poll.id}/comments`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ body: commentBody, voterTokenHash: hash }),
		});
		if (res.status === 201) {
			commentSent = true;
		} else {
			const b = await res.json();
			commentError = b.message ?? 'Could not send comment';
		}
	}

	async function handleVote() {
		if (!activeQuestion || selectedOptions.length === 0) return;
		submitting = true;
		errorMsg = '';
		try {
			const hash = await hashToken(voterToken);
			const res = await fetch(`/api/polls/${data.poll.id}/votes`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					questionId: activeQuestion.id,
					optionIds: selectedOptions,
					voterTokenHash: hash
				})
			});

			if (res.ok) {
				// Write to localStorage
				const voted_qs: string[] = JSON.parse(localStorage.getItem('piv_voted_questions') ?? '[]');
				if (!voted_qs.includes(activeQuestion.id)) voted_qs.push(activeQuestion.id);
				localStorage.setItem('piv_voted_questions', JSON.stringify(voted_qs));

				const history: object[] = JSON.parse(localStorage.getItem('piv_vote_history') ?? '[]');
				history.unshift({
					pollId: data.poll.id,
					pollTitle: data.poll.title,
					votedAt: new Date().toISOString(),
					questionCount: data.questions.length
				});
				localStorage.setItem('piv_vote_history', JSON.stringify(history));

				const nextIndex = activeQuestionIndex + 1;
				if (nextIndex < data.questions.length) {
					applyQuestionChange(nextIndex);
				} else {
					voted = true;
				}
				startSSE();
			} else if (res.status === 409) {
				alreadyVoted = true;
			} else if (res.status === 403) {
				const body = await res.json();
				if (body.error === 'poll_closed') {
					statusOverride = 'closed';
				} else {
					errorMsg = body.error ?? 'Cannot vote right now';
				}
			} else {
				errorMsg = 'Something went wrong. Please try again.';
			}
		} finally {
			submitting = false;
		}
	}
</script>

<div
	class="min-h-screen p-6"
	style="--brand: {data.poll.brandColor}"
>
	<div class="mx-auto max-w-lg space-y-6">
		<h1 class="text-2xl font-bold">{data.poll.title}</h1>

		{#if countdown}
			<p data-testid="countdown" class="text-sm text-muted-foreground">Closes in {countdown}</p>
		{/if}
		{#if data.poll.maxVotes}
			<p data-testid="vote-progress" class="text-sm text-muted-foreground">{total} / {data.poll.maxVotes} votes cast</p>
		{/if}

		{#if pollStatus === 'closed'}
			<div class="rounded-lg border border-border bg-muted p-6 text-center space-y-3">
				<p class="text-lg font-semibold">This poll is closed</p>
				<a href="/poll/{data.poll.id}/results" class="text-primary underline text-sm">
					View results →
				</a>
			</div>
		{:else if !activeQuestion}
			<p class="text-muted-foreground">No active question at the moment.</p>
		{:else if voted}
			<div class="rounded-lg border border-border bg-muted p-6 text-center space-y-3">
				<p class="text-lg font-semibold">✓ Vote recorded!</p>
				<a href="/poll/{data.poll.id}/results" class="text-primary underline text-sm">
					View results →
				</a>
			</div>
			{#if data.poll.allowComments && !commentSent}
				<div class="space-y-2">
					<textarea
						bind:value={commentBody}
						maxlength={280}
						placeholder="Anything else? (optional, anonymous)"
						class="w-full rounded-lg border border-border bg-background p-3 text-sm resize-none h-20"
					></textarea>
					<div class="flex items-center justify-between">
						<span class="text-xs text-muted-foreground">{commentBody.length}/280</span>
						<button
							type="button"
							onclick={submitComment}
							disabled={commentBody.trim().length === 0}
							class="rounded-lg bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
						>
							Send
						</button>
					</div>
					{#if commentError}
						<p class="text-xs text-destructive">{commentError}</p>
					{/if}
				</div>
			{:else if commentSent}
				<p class="text-sm text-muted-foreground text-center">Comment sent. Thanks!</p>
			{/if}
		{:else if alreadyVoted}
			<div class="rounded-lg border border-border bg-muted p-6 text-center">
				<p class="text-muted-foreground">
					You've already voted on this question. Waiting for the next one…
				</p>
			</div>
		{:else}
			<div class="space-y-4">
				<p class="text-lg font-semibold">{activeQuestion.text}</p>
				<p class="text-xs text-muted-foreground">
					{activeQuestion.allowMulti ? 'Select all that apply' : 'Select one'}
				</p>

				<div class="space-y-2">
					{#each activeQuestion.options as option (option.id)}
						<button
							type="button"
							onclick={() => toggleOption(option.id)}
							class="flex w-full items-center gap-3 rounded-lg border border-border p-4 text-left transition-colors hover:bg-muted
								{selectedOptions.includes(option.id) ? 'border-[var(--brand)] bg-muted' : ''}"
						>
							{#if activeQuestion.allowMulti}
								<span class="flex h-4 w-4 items-center justify-center rounded border border-input
									{selectedOptions.includes(option.id) ? 'bg-[var(--brand)] border-[var(--brand)]' : ''}">
									{#if selectedOptions.includes(option.id)}
										<span class="text-white text-xs">✓</span>
									{/if}
								</span>
							{:else}
								<span class="flex h-4 w-4 items-center justify-center rounded-full border border-input
									{selectedOptions.includes(option.id) ? 'border-[var(--brand)]' : ''}">
									{#if selectedOptions.includes(option.id)}
										<span class="h-2 w-2 rounded-full bg-[var(--brand)]"></span>
									{/if}
								</span>
							{/if}
							<span>{option.text}</span>
						</button>
					{/each}
				</div>

				{#if errorMsg}
					<p class="text-sm text-destructive">{errorMsg}</p>
				{/if}

				<button
					type="button"
					onclick={handleVote}
					disabled={selectedOptions.length === 0 || submitting}
					class="w-full rounded-lg bg-[var(--brand)] px-4 py-3 font-semibold text-white transition-opacity
						disabled:opacity-50 disabled:cursor-not-allowed"
				>
					{submitting ? 'Submitting…' : 'Submit Vote'}
				</button>
			</div>
		{/if}
	</div>
</div>
