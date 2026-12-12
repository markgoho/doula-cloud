<script lang="ts">
	import { page } from '#lib/appState.svelte.js';

	let { children } = $props();
</script>

{#key page.params.clientId}
	{@render children()}
{/key}
