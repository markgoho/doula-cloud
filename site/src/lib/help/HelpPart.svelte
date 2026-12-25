<!--
@component
One part of a section, with its anchor: the number of its marker, its words,
steps and notes, and its pictures beside them where there is room.
-->
<script lang="ts">
	import HelpList from './HelpList.svelte';
	import HelpNotes from './HelpNotes.svelte';
	import type { PartView } from './pages.js';
	import Runs from './Runs.svelte';

	// `level` is 3 under a group's heading.
	let { part, level }: { part: PartView; level: 2 | 3 } = $props();
</script>

<section id={part.key}>
	<div class="words">
		<svelte:element this={`h${level}`} class={level === 2 ? 'heading' : 'heading is-small'}>
			{#if part.number}<span class="number">{part.number}</span>{/if}
			<span>{part.heading}</span>
		</svelte:element>
		{#each part.words as line, index (index)}<p><Runs runs={line} /></p>{/each}
		{#if part.steps.length > 0}
			<ol>
				{#each part.steps as step, index (index)}<li><Runs runs={step} /></li>{/each}
			</ol>
		{/if}
		{#if part.pages.length > 0}<HelpList links={part.pages} />{/if}
		{#if part.notes.length > 0}<HelpNotes notes={part.notes} />{/if}
	</div>
	{#each part.pictures as view (view.src)}
		<!-- eslint-disable-next-line svelte/no-inline-styles -- the picture's own width, from its facts -->
		<img src={view.src} alt={view.alt} width={view.width} height={view.height} loading="lazy" style:--picture-width={`${view.width}px`} />
	{/each}
</section>

<style>
	section {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-5) var(--space-8);
		padding-block-start: var(--space-4);
		scroll-margin-block-start: var(--space-4);
	}

	.words {
		flex: 1 1 min(100%, 20rem);
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
		min-inline-size: 0;
		max-inline-size: var(--measure);
	}

	.heading {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
	}

	.is-small {
		font-size: var(--text-subheading-size);
		letter-spacing: var(--text-subheading-tracking);
	}

	.number {
		display: grid;
		place-items: center;
		flex: none;
		inline-size: var(--marker-size);
		block-size: var(--marker-size);
		border-radius: 50%;
		background: var(--color-on-surface);
		color: var(--color-surface);
		font-size: var(--text-meta-size);
		line-height: 1;
	}

	p,
	ol {
		max-inline-size: var(--measure);
	}

	ol {
		padding-inline-start: var(--space-6);
		list-style: decimal;
	}

	ol li + li {
		margin-block-start: var(--space-2);
	}

	/* A list of pages has no lines to keep short. */
	.words:has(> :global(ul)) {
		flex-basis: 100%;
		max-inline-size: none;
	}

	/* Beside the words where its own width fits there, and under them where it doesn't. */
	img {
		--picture-most: 34rem; /* tokens:ignore -- the widest a part's picture is, so words fit beside it */
		flex: 0 1 min(100%, var(--picture-width));
		box-sizing: border-box;
		min-inline-size: min(100%, var(--picture-width), var(--picture-most));
		max-inline-size: var(--picture-most);
		block-size: auto;
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius-card);
	}
</style>
