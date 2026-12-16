<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import System from '#lib/components/System.svelte';

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

<svelte:head><title>System – DoulaCloud operations</title></svelte:head>

<Heading level={1} text="System" />
<p class="sub">What the service is doing. Times are New York time.</p>
<System onsignedout={signedOut} />
