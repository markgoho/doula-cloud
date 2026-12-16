<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import UnitCost from '#lib/components/UnitCost.svelte';

	const month = $derived(page.url.searchParams.get('month') ?? undefined);

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

<svelte:head><title>Unit cost – DoulaCloud operations</title></svelte:head>

<h1>Unit cost</h1>
{#key month}
	<UnitCost {month} onsignedout={signedOut} />
{/key}
