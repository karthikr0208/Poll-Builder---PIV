<script lang="ts">
	let {
		options,
		counts,
		brandColor,
	}: {
		options: Array<{ id: string; text: string }>;
		counts: Record<string, number>;
		brandColor: string;
	} = $props();

	let widthPercents = $derived.by(() => {
		const total = Object.values(counts).reduce((s, n) => s + n, 0) || 1;
		return Object.fromEntries(options.map((o) => [o.id, ((counts[o.id] ?? 0) / total) * 100]));
	});
</script>

<div class="space-y-4">
	{#each options as option (option.id)}
		<div class="space-y-1">
			<div class="flex items-center justify-between text-white">
				<span class="text-[28px] font-semibold leading-tight">{option.text}</span>
				<span class="ml-4 text-xl font-mono tabular-nums">{counts[option.id] ?? 0}</span>
			</div>
			<div class="h-10 w-full rounded-lg bg-white/10 overflow-hidden">
				<div
					class="h-full rounded-lg"
					style="width: {widthPercents[option.id] ?? 0}%; background-color: {brandColor}; transition: width 600ms cubic-bezier(0.33, 1, 0.68, 1);"
				></div>
			</div>
		</div>
	{/each}
</div>
