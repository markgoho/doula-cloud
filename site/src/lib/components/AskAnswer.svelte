<!--
@component
What one question got back (#4578), as plain text. A fixed line that names
a page links to it in place.
-->
<script lang="ts">
	import type { Shown } from '#lib/ask.js';
	import LinkedWords from '#lib/components/LinkedWords.svelte';

	let { reply }: { reply: Shown } = $props();

	const paragraphs = $derived(reply.answer.split(/\n+/));
	const named = $derived(reply.guide ? [reply.guide] : []);
</script>

{#each paragraphs as words, index (index)}
	<p><LinkedWords {words} pages={named} /></p>
{/each}

<style>
	p {
		overflow-wrap: anywhere;
	}
</style>
