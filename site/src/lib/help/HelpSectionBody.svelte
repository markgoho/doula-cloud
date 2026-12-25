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

<div class="section" class:has-screen={body.screen !== undefined}>
	{#if body.screen}
		<!-- eslint-disable-next-line svelte/no-inline-styles -- the picture's own shape, from its facts -->
		<div class="screen" style:--shape={body.screen.width / body.screen.height}>
			<img src={body.screen.src} alt={body.screen.alt} width={body.screen.width} height={body.screen.height} />
			{#each body.markers as marker (marker.number)}
				<!-- eslint-disable-next-line svelte/no-inline-styles -- the marker's own place, from the picture's facts -->
				<a style:--x={`${marker.x}%`} style:--y={`${marker.y}%`} href={marker.href} aria-label={`${marker.number}, ${marker.name}`}
					><span>{marker.number}</span></a
				>
			{/each}
		</div>
	{/if}

	<div class="parts">
		{#each body.groups as group, index (index)}
			{#if group.heading}
				<h2 class="group">{group.heading}</h2>
			{/if}
			{#each group.parts as part (part.key)}
				<HelpPart {part} level={group.heading === undefined ? 2 : 3} />
			{/each}
		{/each}

		{#if body.foot}<div class="foot"><HelpNotes notes={[body.foot]} /></div>{/if}

		{#if body.related.length > 0}
			<nav aria-labelledby="related-pages"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
				<h2 id="related-pages">Related pages</h2>
				<ul>
					{#each body.related as link (link.href)}
						<li><a href={link.href}>{link.name}</a></li>
					{/each}
				</ul>
			</nav>
		{/if}
	</div>
</div>

<style>
	h2 {
		font-size: var(--text-heading-size);
		font-weight: var(--text-heading-weight);
		line-height: var(--text-heading-leading);
		letter-spacing: var(--text-heading-tracking);
	}

	.section,
	.parts {
		display: flex;
		flex-direction: column;
		gap: var(--space-6);
		min-inline-size: 0;
	}

	.foot {
		max-inline-size: var(--measure);
	}

	.group {
		padding-block-start: var(--space-5);
	}

	.screen {
		position: relative;
		isolation: isolate;
	}

	/* A screen is never drawn larger than it was taken. */
	.screen {
		max-inline-size: 80rem; /* tokens:ignore -- the width of a whole screen's picture */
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

	nav h2 {
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
	}

	nav a {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--hit-target-min);
		color: var(--color-primary);
	}

	/* Where a whole screen and its parts fit side by side, so the numbers stay in
	   sight while their parts are read. A tall screen is held to about the
	   window's height, down to the width its words can still be read at. */
	@container help (inline-size >= 105rem) {
		.has-screen {
			flex-direction: row;
			align-items: flex-start;
			gap: var(--space-10);
		}

		.has-screen .screen {
			position: sticky;
			inset-block-start: var(--space-4);
			flex: 0 1 auto;
			inline-size: max(40rem, (100dvh - var(--space-8)) * var(--shape)); /* tokens:ignore -- the narrowest a whole screen is read at */
		}

		.has-screen .parts {
			flex: 1 1 0;
			min-inline-size: 34rem; /* tokens:ignore -- a part's picture at its own width, and its edge */
		}

		.section:not(.has-screen) .parts {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(min(100%, 40rem), 1fr)); /* tokens:ignore -- a part's words with its picture beside or under them */
			align-items: start;
			gap: var(--space-8) var(--space-10);
		}

		.parts > .group,
		.parts > .foot,
		.parts > nav {
			grid-column: 1 / -1;
		}
	}

	/* Where a full-size number starts to cover whole words of the shrunken picture. */
	@container help (inline-size < 48rem) {
		.screen span {
			inline-size: var(--marker-size-sm);
			block-size: var(--marker-size-sm);
		}
	}
</style>
