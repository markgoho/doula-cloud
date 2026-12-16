<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import { page } from '$app/state';
	import type { Operator } from '#lib/session.js';

	const operator = $derived(page.data.operator as Operator);
</script>

<svelte:head><title>DoulaCloud operations</title></svelte:head>

{#if operator}
	<Heading level={1} text="DoulaCloud operations" />
	<p>You are signed in as {operator.name} ({operator.email}).</p>
{/if}
