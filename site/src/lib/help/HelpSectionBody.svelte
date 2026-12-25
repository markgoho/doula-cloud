<!--
@component
A section as one reader has it: the whole screen with its numbered markers,
then a part for each.

The numbers are drawn here, over the picture, from the positions the picture
command wrote beside it, and each is a link to its part.
-->
<script lang="ts">
	import HelpNotes from './HelpNotes.svelte';
	import HelpPart from './HelpPart.svelte';
	import type { HelpBody } from './pages.js';

	let { body }: { body: Extract<HelpBody, { kind: 'section' }> } = $props();
</script>

{#if body.screen}
	<div class="screen">
		<img src={body.screen.src} alt={body.screen.alt} width={body.screen.width} height={body.screen.height} />
		{#each body.markers as marker (marker.number)}
			<!-- eslint-disable-next-line svelte/no-inline-styles -- the marker's own place, from the picture's facts -->
			<a style:--x={`${marker.x}%`} style:--y={`${marker.y}%`} href={marker.href} aria-label={`${marker.number}, ${marker.name}`}
				><span>{marker.number}</span></a
			>
		{/each}
	</div>
{/if}

{#each body.groups as group, index (index)}
	{#if group.heading}
		<h2 class="group">{group.heading}</h2>
	{/if}
	{#each group.parts as part (part.key)}
		<HelpPart {part} level={group.heading === undefined ? 2 : 3} />
	{/each}
{/each}

{#if body.foot}<HelpNotes notes={[body.foot]} />{/if}

{#if body.next.length > 0}
	<nav aria-labelledby="read-next"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
		<h2 id="read-next">Read next</h2>
		<ul>
			{#each body.next as link (link.href)}
				<li><a href={link.href}>{link.name}</a></li>
			{/each}
		</ul>
	</nav>
{/if}

<style>
	h2 {
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
	}

	.group {
		padding-block-start: var(--space-5);
	}

	.screen {
		position: relative;
		isolation: isolate;
	}

	img {
		display: block;
		box-sizing: border-box;
		inline-size: 100%;
		block-size: auto;
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius-card);
	}

	/* The link is as big as a finger needs, and its number is drawn smaller, to
	   hide less of the screen. No translate here: it would hold the number in a
	   layer of its own, under the next link. */
	.screen a {
		position: absolute;
		inset-inline-start: calc(var(--x) - var(--hit-target-min) / 2);
		inset-block-start: calc(var(--y) - var(--hit-target-min) / 2);
		display: grid;
		place-items: center;
		inline-size: var(--hit-target-min);
		block-size: var(--hit-target-min);
		text-decoration: none;
	}

	/* Over every link, so where two are close a press on a number opens its own part. */
	.screen span {
		z-index: 1;
		display: grid;
		place-items: center;
		inline-size: var(--marker-size);
		block-size: var(--marker-size);
		border-radius: 50%;
		background: var(--color-on-surface);
		color: var(--color-surface);
		box-shadow: 0 0 0 var(--border-active) var(--color-surface);
		font-size: var(--text-meta-size);
		font-weight: var(--font-weight-semibold);
		line-height: 1;
	}

	.screen a:focus-visible {
		outline: none;
	}

	.screen a:focus-visible span {
		outline: calc(2 * var(--focus-ring-width)) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-6);
		padding: 0;
		list-style: none;
	}

	nav a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
		color: var(--color-primary);
	}

	/* Where a full-size number starts to cover whole words of the shrunken picture. */
	@container help (inline-size < 48rem) {
		.screen span {
			inline-size: var(--marker-size-sm);
			block-size: var(--marker-size-sm);
		}
	}
</style>
