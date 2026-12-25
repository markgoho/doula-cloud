<!--
@component
The way in to /ask from a page of the site (#4586, ADR-0085): the three
questions docs/copy/ask-page.md gives that page, and a link to ask another.
Each is a plain link, so it works with JavaScript off.
-->
<script lang="ts">
	import { askCopy, pick } from '#lib/askWords.js';
	import EntrySection from '#lib/components/EntrySection.svelte';
	import PressQuestions from '#lib/components/PressQuestions.svelte';

	let { page }: { page: string } = $props();

	const words = pick(askCopy.page, ['ways-in', 'own-question']);
	const questions = $derived(askCopy.questions.filter((question) => question.page === page));
</script>

<EntrySection heading={words['ways-in']}>
	<PressQuestions {questions} />
	<p><a href="/ask">{words['own-question']}</a></p>
</EntrySection>
