<script lang="ts">
	import { onMount } from 'svelte';
	import QRCode from 'qrcode';

	let { url, size = 200 }: { url: string; size?: number } = $props();

	let svgString = $state('');

	onMount(async () => {
		svgString = await QRCode.toString(url, { type: 'svg' });
	});
</script>

{#if svgString}
	<div style="width: {size}px; height: {size}px;">
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html svgString}
	</div>
{:else}
	<div style="width: {size}px; height: {size}px;" class="bg-muted rounded"></div>
{/if}
