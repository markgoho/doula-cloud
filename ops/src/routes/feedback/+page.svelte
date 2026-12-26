<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import FeedbackBrowser from '#lib/components/FeedbackBrowser.svelte';
	import { feedbackHref, feedbackListOf } from '#lib/feedback.js';
	import { feedbackLists } from './heldLists.js';

	const lists = feedbackLists();

	let returnedFrom = $state<string>();

	afterNavigate(({ from }) => {
		returnedFrom = from?.params?.feedbackId;
	});
</script>

<svelte:head><title>Feedback – DoulaCloud operations</title></svelte:head>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- feedbackHref resolves it -->
<FeedbackBrowser {lists} shown={feedbackListOf(page.url)} {returnedFrom} onshow={(list) => void goto(feedbackHref(list), { reset: false })} />
