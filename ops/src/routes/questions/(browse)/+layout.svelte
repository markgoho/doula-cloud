<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { QuestionList } from '#lib/questionList.svelte.js';
	import { keepQuestionList } from './heldList.js';

	let { children } = $props();

	// Held here, so an opened question's way back finds the list as it was left.
	keepQuestionList(new QuestionList(() => goto(resolve('/sign-in')), fetch));
</script>

{@render children()}
