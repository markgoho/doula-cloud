<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import MonthlyCredits from '#lib/components/MonthlyCredits.svelte';

	const month = $derived(page.url.searchParams.get('month') ?? undefined);

	function show(next: string) {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved, with the month added
		void goto(`${resolve('/credits')}?month=${next}`, { reset: false });
	}

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

<svelte:head><title>Monthly Credits – DoulaCloud operations</title></svelte:head>

<MonthlyCredits {month} onmonth={show} onsignedout={signedOut} />
