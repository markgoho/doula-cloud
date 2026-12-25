<!--
@component
What one question got back (#4578): the words as plain text, and the pages
an answer came from. A fixed line that names a page links to it in place.
-->
<script lang="ts">
	import { piecesOf, type Shown } from '#lib/ask.js';

	let { reply, source }: { reply: Shown; source: string } = $props();

	const paragraphs = $derived(reply.answer.split(/\n+/).map((text) => piecesOf(text, reply.isAnswer ? [] : reply.pages)));
	const pages = $derived(reply.isAnswer ? reply.pages : []);
</script>

{#each paragraphs as pieces, index (index)}
	<p>{#each pieces as piece, at (at)}{#if piece.href}<a href={piece.href}>{piece.text}</a>{:else}{piece.text}{/if}{/each}</p>
{/each}
{#if pages.length > 0}
	<div class="from">
		<p>{source}</p>
		<ul>
			{#each pages as page (page.path)}
				<li><a href={page.path}>{page.title}</a></li>
			{/each}
		</ul>
	</div>
{/if}

<style>
	p {
		overflow-wrap: anywhere;
	}

	a {
		color: var(--color-primary);
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	.from,
	ul {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-4);
	}

	.from {
		color: var(--color-on-surface-variant);
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
	}

	ul {
		padding: 0;
		list-style: none;
	}

	li a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
	}
</style>
