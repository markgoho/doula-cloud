<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import SalesByState from '#lib/components/SalesByState.svelte';

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

<svelte:head><title>Sales by state – DoulaCloud operations</title></svelte:head>

<Heading level={1} text="Sales by state" />
<SalesByState onsignedout={signedOut} />
