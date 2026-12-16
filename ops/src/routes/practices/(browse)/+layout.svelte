<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import PracticeBrowser from '#lib/components/PracticeBrowser.svelte';
	import type { PracticeListKind } from '#lib/practices.js';

	let { children } = $props();

	const kind = $derived.by((): PracticeListKind => {
		if (page.route.id?.includes('/dormant')) return 'dormant';
		if (page.route.id?.includes('/deleted')) return 'deleted';
		return 'live';
	});

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}
</script>

{#key kind}
	<PracticeBrowser list={kind} selectedId={page.params.practiceId} onsignedout={signedOut} />
{/key}
{@render children()}
