<script lang="ts">
	import { goto } from '$app/navigation';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';

	let title = $state('');
	let brandColor = $state('#6366f1');
	let allowComments = $state(true);
	let expiryMode = $state<'none' | 'datetime' | 'maxvotes'>('none');
	let expiresAt = $state('');
	let maxVotes = $state<number | null>(null);
	let questions = $state([
		{ text: '', allowMulti: false, options: [{ text: '' }, { text: '' }] }
	]);
	let submitting = $state(false);
	let errorMsg = $state('');

	let canSubmit = $derived(
		title.trim().length > 0 &&
			questions.every(
				(q) => q.text.trim() && q.options.filter((o) => o.text.trim()).length >= 2
			)
	);

	function addQuestion() {
		questions = [
			...questions,
			{ text: '', allowMulti: false, options: [{ text: '' }, { text: '' }] }
		];
	}

	function removeQuestion(i: number) {
		if (questions.length <= 1) return;
		questions = questions.filter((_, idx) => idx !== i);
	}

	function addOption(qi: number) {
		questions = questions.map((q, idx) =>
			idx === qi ? { ...q, options: [...q.options, { text: '' }] } : q
		);
	}

	function removeOption(qi: number, oi: number) {
		if (questions[qi].options.length <= 2) return;
		questions = questions.map((q, idx) =>
			idx === qi ? { ...q, options: q.options.filter((_, i) => i !== oi) } : q
		);
	}

	async function handleSubmit() {
		submitting = true;
		errorMsg = '';
		try {
			const res = await fetch('/api/polls', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					title,
					brandColor,
					allowComments,
					expiresAt: expiryMode === 'datetime' ? expiresAt : null,
					maxVotes: expiryMode === 'maxvotes' ? maxVotes : null,
					questions: questions.map((q) => ({
						text: q.text,
						allowMulti: q.allowMulti,
						options: q.options.filter((o) => o.text.trim())
					}))
				})
			});
			if (res.ok) {
				const { pollId, adminToken } = await res.json();
				goto(`/poll/${pollId}/admin?token=${adminToken}`);
			} else {
				const data = await res.json();
				errorMsg = data.message ?? 'Failed to create poll';
			}
		} finally {
			submitting = false;
		}
	}
</script>

<div class="mx-auto max-w-2xl px-4 py-10">
	<h1 class="mb-8 text-3xl font-bold">Build Your Poll</h1>

	<div class="space-y-6">
		<!-- Title -->
		<div class="space-y-2">
			<Label for="title">Poll title</Label>
			<Input
				id="title"
				bind:value={title}
				placeholder="e.g. Team feedback survey"
				maxlength={200}
			/>
		</div>

		<!-- Brand color -->
		<div class="flex items-center gap-3">
			<Label for="brand-color">Brand color</Label>
			<input
				id="brand-color"
				type="color"
				bind:value={brandColor}
				class="h-9 w-14 cursor-pointer rounded border border-input bg-background p-1"
			/>
			<span class="text-sm text-muted-foreground">{brandColor}</span>
		</div>

		<!-- Allow comments -->
		<div class="flex items-center gap-3">
			<input
				id="allow-comments"
				type="checkbox"
				bind:checked={allowComments}
				class="h-4 w-4 rounded border border-input"
			/>
			<Label for="allow-comments">Allow audience comments</Label>
		</div>

		<!-- Expiry -->
		<div class="space-y-2">
			<Label>Expiry</Label>
			<div class="flex gap-4 text-sm">
				{#each [['none', 'None'], ['datetime', 'Expires at date/time'], ['maxvotes', 'Max votes']] as [val, label] (val)}
					<label class="flex items-center gap-2 cursor-pointer">
						<input
							type="radio"
							bind:group={expiryMode}
							value={val}
							class="h-4 w-4"
						/>
						{label}
					</label>
				{/each}
			</div>
			{#if expiryMode === 'datetime'}
				<Input type="datetime-local" bind:value={expiresAt} class="mt-2" />
			{/if}
			{#if expiryMode === 'maxvotes'}
				<Input
					type="number"
					bind:value={maxVotes}
					min={1}
					placeholder="e.g. 100"
					class="mt-2 w-40"
				/>
			{/if}
		</div>

		<!-- Questions -->
		<div class="space-y-6">
			{#each questions as question, qi (qi)}
				<div class="rounded-lg border border-border p-4 space-y-3">
					<div class="flex items-center justify-between">
						<span class="text-sm font-semibold text-muted-foreground">Question {qi + 1}</span>
						{#if questions.length > 1}
							<button
								type="button"
								onclick={() => removeQuestion(qi)}
								class="text-xs text-destructive hover:underline"
							>
								Remove
							</button>
						{/if}
					</div>

					<Input
						bind:value={question.text}
						placeholder="Ask your audience something…"
					/>

					<div class="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							id="multi-{qi}"
							bind:checked={question.allowMulti}
							class="h-4 w-4 rounded border border-input"
						/>
						<Label for="multi-{qi}">Allow multiple selections</Label>
					</div>

					<div class="space-y-2 pl-2">
						{#each question.options as option, oi (oi)}
							<div class="flex items-center gap-2">
								<Input
									bind:value={option.text}
									placeholder="Option {oi + 1}"
									class="flex-1"
								/>
								{#if question.options.length > 2}
									<button
										type="button"
										onclick={() => removeOption(qi, oi)}
										class="text-muted-foreground hover:text-destructive"
										aria-label="Remove option"
									>
										✕
									</button>
								{/if}
							</div>
						{/each}
						<button
							type="button"
							onclick={() => addOption(qi)}
							class="text-sm text-primary hover:underline"
						>
							+ Add option
						</button>
					</div>
				</div>
			{/each}
		</div>

		<Button type="button" variant="outline" onclick={addQuestion} class="w-full">
			+ Add Question
		</Button>

		{#if errorMsg}
			<p class="text-sm text-destructive">{errorMsg}</p>
		{/if}

		<Button
			type="button"
			onclick={handleSubmit}
			disabled={!canSubmit || submitting}
			class="w-full"
			size="lg"
		>
			{submitting ? 'Publishing…' : 'Publish Poll'}
		</Button>
	</div>
</div>
