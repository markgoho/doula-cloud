<script lang="ts">
	import Heading from '$ui/atoms/Heading.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import StediNotices from '#lib/components/StediNotices.svelte';

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

<svelte:head><title>Stedi notices – DoulaCloud operations</title></svelte:head>

<Heading level={1} text="Stedi notices" />
<p class="sub">Send the email, then record it here.</p>
<StediNotices onsignedout={signedOut} />
