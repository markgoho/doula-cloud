<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import FeedbackBrowser from '#lib/components/FeedbackBrowser.svelte';

	let { children } = $props();

	const list = $derived(page.route.id?.includes('/unopened') ? 'unopened' : 'all');

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

{#key list}
	<FeedbackBrowser {list} selectedId={page.params.feedbackId} onsignedout={signedOut} />
{/key}
{@render children()}
