<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { cannotBeReachedDraft } from '#lib/cannotBeReachedDraft.svelte.js';

	let { children }: { children: Snippet } = $props();

	const practiceId = $derived(page.params.practiceId!);

	// Before the pages below draw, and again when the address moves to another Practice.
	$effect.pre(() => {
		const scope = practiceId;
		untrack(() => cannotBeReachedDraft.start(scope));
	});
</script>

{#key practiceId}
	{@render children()}
{/key}
