<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import PracticeBrowser from '#lib/components/PracticeBrowser.svelte';
	import { practiceListOf, practicesHref } from '#lib/practices.js';
	import { practiceLists } from './heldLists.js';

	const lists = practiceLists();

	let returnedFrom = $state<string>();

	afterNavigate(({ from }) => {
		returnedFrom = from?.params?.practiceId;
	});
</script>

<svelte:head><title>Practices – DoulaCloud operations</title></svelte:head>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- practicesHref resolves it -->
<PracticeBrowser {lists} shown={practiceListOf(page.url)} {returnedFrom} onshow={(kind) => void goto(practicesHref(kind), { reset: false })} />
