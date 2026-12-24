<!-- PROTOTYPE (#4427): the way in from another page, drawn three ways. -->
<script lang="ts">
	import EntrySection from '../src/lib/components/EntrySection.svelte';
	import QuestionButtons from './QuestionButtons.svelte';
	import QuestionForm from './QuestionForm.svelte';
	import { ask } from './ask.svelte.js';

	let { heading, questions }: { heading: string; questions: string[] } = $props();
</script>

<div data-entry>
	<EntrySection {heading}>
		{#if ask.entry === 'link'}
			<p><a href="/ask">Ask a question</a> and get an automated answer right away.</p>
		{:else if ask.entry === 'questions'}
			<QuestionButtons {questions} />
			<p><a href="/ask">Ask your own question</a></p>
		{:else}
			<QuestionForm id="entry-question" rows={2} />
		{/if}
	</EntrySection>
</div>
