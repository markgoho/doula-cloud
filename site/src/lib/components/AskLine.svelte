<!--
@component
One link to /ask inside a section, where a reader is likely to have a question
the page doesn't answer. Its words are in docs/copy/ask-page.md, and the Q&A
doesn't read them as the page's own (`[data-ways-in]`, as in `WaysIn`).
-->
<script lang="ts">
	import { askCopy, pick } from '#lib/askWords.js';

	let { line }: { line: 'ask-needs' | 'ask-counts' } = $props();

	const words = $derived(pick(askCopy.page, [line]));
</script>

<p data-ways-in><a href="/ask">{words[line]}</a></p>
