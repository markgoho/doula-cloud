<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import OpenedQuestion from '#lib/components/OpenedQuestion.svelte';
	import { listHref } from '#lib/questions.js';
	import { questionList } from '../heldList.js';

	const questions = questionList();
</script>

<svelte:head><title>Question – DoulaCloud operations</title></svelte:head>

{#key page.params.questionId}
	<OpenedQuestion
		questionId={page.params.questionId!}
		backHref={listHref(questions.filters)}
		onmarked={(question) => questions.marked(question)}
		onsignedout={() => void goto(resolve('/sign-in'))}
	/>
{/key}
