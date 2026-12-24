<!--
PROTOTYPE (#4427), C: a running list. Every answer stays on the page in the
order it was asked, and the box follows the last one. Three questions to
start with, gone after the first.
-->
<script lang="ts">
	import ReadingPage from '../src/lib/components/ReadingPage.svelte';
	import About from './About.svelte';
	import QuestionButtons from './QuestionButtons.svelte';
	import QuestionForm from './QuestionForm.svelte';
	import ReplyBody from './ReplyBody.svelte';
	import { ask } from './ask.svelte.js';
	import { STARTERS } from './fixtures.js';

	// The question just asked is brought to the top, and focus goes with it.
	function arrive(element: HTMLElement) {
		if (element.dataset['last'] !== 'true') return;
		element.focus({ preventScroll: true });
		element.scrollIntoView({ block: 'start', behavior: 'smooth' });
	}
</script>

<ReadingPage title="Ask about DoulaCloud">
	<About />
	{#if ask.exchanges.length > 0}
		<ol>
			{#each ask.exchanges as exchange (exchange.id)}
				<li>
					<h2 tabindex="-1" data-last={exchange === ask.latest} {@attach arrive}>{exchange.question}</h2>
					<div class="answer"><ReplyBody {exchange} /></div>
				</li>
			{/each}
		</ol>
	{:else}
		<div class="starters">
			<QuestionButtons questions={STARTERS} />
		</div>
	{/if}
	{#if !ask.isClosed}
		<QuestionForm label={ask.exchanges.length > 0 ? 'Ask another question' : 'Your question'} />
	{/if}
</ReadingPage>

<style>
	ol {
		display: flex;
		flex-direction: column;
		gap: var(--space-8);
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	h2 {
		scroll-margin-block-start: var(--space-4);
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
		overflow-wrap: anywhere;
		outline: none;
	}

	.answer {
		padding: var(--space-5);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-bright);
	}
</style>
