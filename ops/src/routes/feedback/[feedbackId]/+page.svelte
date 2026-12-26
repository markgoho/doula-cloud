<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import OpenedFeedback from '#lib/components/OpenedFeedback.svelte';
	import { feedbackHref } from '#lib/feedback.js';
	import { feedbackLists } from '../heldLists.js';

	const lists = feedbackLists();
</script>

<svelte:head><title>Feedback – DoulaCloud operations</title></svelte:head>

{#key page.params.feedbackId}
	<OpenedFeedback
		feedbackId={page.params.feedbackId!}
		backHref={feedbackHref(lists.shown)}
		onsignedout={() => void goto(resolve('/sign-in'))}
	/>
{/key}
