<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import QuestionBrowser from '#lib/components/QuestionBrowser.svelte';
	import { SHOW } from '#lib/listAddress.js';
	import { listHref } from '#lib/questions.js';
	import { questionList } from './heldList.js';

	const questions = questionList();
	const filters = $derived(page.url.searchParams.get(SHOW) ?? undefined);

	let returnedFrom = $state<string>();

	afterNavigate(({ from }) => {
		returnedFrom = from?.params?.questionId;
	});

	function filter(next: string) {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- listHref resolves it
		void goto(listHref(next), { reset: false });
	}
</script>

<svelte:head><title>Questions – DoulaCloud operations</title></svelte:head>

<QuestionBrowser
	{questions}
	{filters}
	{returnedFrom}
	onfilter={filter}
/>
