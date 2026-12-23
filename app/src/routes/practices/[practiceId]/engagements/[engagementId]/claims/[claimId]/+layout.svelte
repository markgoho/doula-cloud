<script lang="ts">
	import { page } from '#lib/appState.svelte.js';

	let { children } = $props();
</script>

{#key page.params.claimId}
	{@render children()}
{/key}
