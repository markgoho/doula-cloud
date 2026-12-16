<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import PracticeList from '#lib/components/PracticeList.svelte';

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
<p class="sub">Newest signup first.</p>
<PracticeList list="live" onsignedout={signedOut} />
