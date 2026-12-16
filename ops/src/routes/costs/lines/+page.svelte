<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import CostLineForm from '#lib/components/CostLineForm.svelte';
	import { freshIdToken } from '#lib/firebase.js';
	import type { Operator } from '#lib/session.js';

	const operator = $derived(page.data.operator as Operator);
	const month = $derived(page.url.searchParams.get('month') ?? undefined);

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

<svelte:head><title>Enter a cost line – DoulaCloud operations</title></svelte:head>

<CostLineForm {month} email={operator.email} stepUp={{ freshIdToken }} onsignedout={signedOut} />
