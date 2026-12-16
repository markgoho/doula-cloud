<script lang="ts">
	import type { Snippet } from 'svelte';
	import { provideInPanel } from '#lib/panelContext.js';

	let { children }: { children: Snippet } = $props();

	provideInPanel();
</script>

{@render children()}
