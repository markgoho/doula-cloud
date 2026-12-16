<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import OperatorLog from '#lib/components/OperatorLog.svelte';

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

<svelte:head><title>Operator log – DoulaCloud operations</title></svelte:head>

<Heading level={1} text="Operator log" />
<p class="sub">Every act, sign-in, sign-out, refused code and recorded read, newest first.</p>
<OperatorLog onsignedout={signedOut} />
