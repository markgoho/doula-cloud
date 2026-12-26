<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import UnitCost from '#lib/components/UnitCost.svelte';

	const month = $derived(page.url.searchParams.get('month') ?? undefined);

	function show(next: string) {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved, with the month added
		void goto(`${resolve('/costs')}?month=${next}`, { reset: false });
	}

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

<svelte:head><title>Unit cost – DoulaCloud operations</title></svelte:head>

<UnitCost {month} onmonth={show} onsignedout={signedOut} />
