<!--
@component
The way in to /ask from a page of the site (#4586, ADR-0085): the three
questions docs/copy/ask-page.md gives that page, and a link to ask another.
Each is a plain link, so it works with JavaScript off. The Q&A doesn't read
these words as the page's own (`askSource.ts` leaves out `[data-ways-in]`).
-->
<script lang="ts">
	import { waysInQuestions } from '#lib/ask.js';
	import { askCopy, pick } from '#lib/askWords.js';
	import EntrySection from '#lib/components/EntrySection.svelte';
	import PageSection from '#lib/components/PageSection.svelte';
	import PressQuestions from '#lib/components/PressQuestions.svelte';

	// `isPlain` on a ReadingPage, whose sections are not cards.
	let { page, isPlain = false }: { page: string; isPlain?: boolean } = $props();

	const words = pick(askCopy.page, ['ways-in', 'own-question']);
	const questions = $derived(waysInQuestions(page, askCopy.questions));
	const Section = $derived(isPlain ? PageSection : EntrySection);
</script>

<div data-ways-in>
	<Section heading={words['ways-in']}>
		<PressQuestions {questions} />
		<p><a href="/ask">{words['own-question']}</a></p>
	</Section>
</div>
