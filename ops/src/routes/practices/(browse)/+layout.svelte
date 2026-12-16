<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import PracticeBrowser from '#lib/components/PracticeBrowser.svelte';

	let { children } = $props();

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

<svelte:head><title>Practices – DoulaCloud operations</title></svelte:head>

<div class="page-head">
	<h1>Practices</h1>
	<div class="actions">
		<a class="pill" href={resolve('/practices/dormant')}>Dormant Practices</a>
		<a class="pill" href={resolve('/practices/deleted')}>Deleted Practices</a>
	</div>
</div>
<PracticeBrowser selectedId={page.params.practiceId} onsignedout={signedOut} />
{@render children()}
