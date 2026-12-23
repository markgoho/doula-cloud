<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Disputes from '#lib/components/Disputes.svelte';

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

<svelte:head><title>Disputes – DoulaCloud operations</title></svelte:head>

<Heading level={1} text="Disputes" />
<Disputes onsignedout={signedOut} />
