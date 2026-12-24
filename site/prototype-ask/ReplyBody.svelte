<!-- PROTOTYPE (#4427): the words of one reply, and the pages they came from. -->
<script lang="ts">
	import type { Exchange } from './ask.svelte.js';

	let { exchange }: { exchange: Exchange } = $props();

	const paragraphs = $derived.by(() => {
		let left = exchange.isDone ? Infinity : exchange.shown;
		return exchange.reply.text.map((text) => {
			const words = text.split(' ');
			const shown = words.slice(0, Math.max(0, left)).join(' ');
			left -= words.length;
			return shown;
		});
	});
	const parts = (text: string) => text.split(/(hello@doula\.cloud)/);
	const isAnswer = $derived(exchange.reply.kind === 'answer');
</script>

<div class="reply">
	<!-- Said when it starts and when it is all there, never word by word. Focus is on the question, so the answer is the next thing read. -->
	<p class="visually-hidden" role="status">{exchange.isDone ? 'Answer ready' : 'Writing the answer'}</p>
	{#if !exchange.isDone && exchange.shown === 0}
		<p class="quiet">Writing the answer</p>
	{/if}
	{#each paragraphs as text, index (index)}
		{#if text}
			<p>
				{#each parts(text) as part, at (at)}{#if part === 'hello@doula.cloud'}<a href="mailto:hello@doula.cloud">{part}</a>{:else}{part}{/if}{/each}
			</p>
		{/if}
	{/each}
	{#if exchange.isDone && exchange.reply.sources}
		<div class="from">
			<p>{isAnswer ? 'Automated answer, from' : 'What the site says'}</p>
			<ul>
				{#each exchange.reply.sources as source (source.path)}
					<li><a href={source.path}>{source.name}</a></li>
				{/each}
			</ul>
		</div>
	{/if}
</div>

<style>
	.reply {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	p {
		margin: 0;
		max-inline-size: var(--measure);
	}

	.quiet,
	.from {
		color: var(--color-on-surface-variant);
	}

	.from {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-3);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-4);
		padding: 0;
		margin: 0;
		list-style: none;
	}

	a {
		color: var(--color-primary);
		overflow-wrap: anywhere;
	}

	li a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
	}
</style>
