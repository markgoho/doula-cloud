<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import PracticeList from '#lib/components/PracticeList.svelte';

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

<svelte:head><title>Deleted Practices – DoulaCloud operations</title></svelte:head>

<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- replaced in the ops two-layer work -->
<h1>Deleted Practices</h1>
<p class="sub">Newest signup first. Each Credit ledger and Stripe Connect record is kept.</p>
<PracticeList onsignedout={signedOut} />
