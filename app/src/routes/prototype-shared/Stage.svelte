<script lang="ts">
	// PROTOTYPE (#3937, #3940): the bar that steps through the screens, the caption, and the frame the app is drawn in. None of it is the app.
	import type { Snippet } from 'svelte';
	import { on } from 'svelte/events';
	import type { Step } from './step.js';

	let {
		title,
		steps,
		current,
		onGo,
		children
	}: { title: string; steps: readonly Step[]; current: number; onGo: (index: number) => void; children: Snippet } = $props();

	let height = $state(800);
	let scroller = $state<HTMLElement>();
	const step = $derived(steps[current]!);

	$effect(() => {
		void current;
		scroller?.scrollTo({ top: 0 });
	});

	// Every link in the frame goes nowhere, unless the screen gave it its own act. A listener on the element itself, so it runs before the router's.
	function stay(frame: HTMLElement) {
		return on(frame, 'click', (event) => {
			if ((event.target as Element).closest('a')) event.preventDefault();
		});
	}
</script>

<div class="stage">
	<header class="bar">
		<div class="row">
			<strong>{title}</strong>
			<nav aria-label="Screens">
				<button type="button" class="move" disabled={current === 0} onclick={() => onGo(current - 1)}>Back</button>
				<span class="dots">
					{#each steps as each, index (each.name)}
						<button type="button" class="dot" aria-current={index === current ? 'step' : undefined} aria-label="{index + 1}. {each.name}" onclick={() => onGo(index)}>{index + 1}</button>
					{/each}
				</span>
				<span class="count">{current + 1} of {steps.length}</span>
				<button type="button" class="move next" disabled={current === steps.length - 1} onclick={() => onGo(current + 1)}>Next</button>
			</nav>
		</div>
		<p class="caption"><strong>{step.who}</strong> {step.caption}</p>
	</header>
	<div class="frame">
		<div class="scroller" bind:this={scroller} bind:clientHeight={height} style:--frame-height="{height}px" {@attach stay}>
			{@render children()}
		</div>
	</div>
</div>

<style>
	:global(html) {
		scrollbar-gutter: auto;
	}

	.stage {
		container: prototype-stage / inline-size;
		position: fixed;
		inset: 0;
		display: flex;
		flex-direction: column;
	}

	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.bar {
		flex: none;
		display: grid;
		gap: var(--space-1);
		padding: var(--space-2) var(--space-4) var(--space-3);
		background: oklch(24% 0.031 311);
		color: oklch(95% 0.01 321);
		font-size: 0.9375rem;
		line-height: 1.4;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1) var(--space-4);
	}

	nav {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	button {
		min-block-size: 2.25rem;
		border: 0;
		border-radius: var(--radius-pill);
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}

	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	button:focus-visible {
		outline: 2px solid currentcolor;
		outline-offset: 1px;
	}

	button:disabled {
		opacity: 0.4;
		cursor: default;
	}

	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.dot {
		min-inline-size: 2.25rem;
	}

	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.move {
		padding-inline: var(--space-3);
		background: oklch(36% 0.035 311);
	}

	.next:not(:disabled),
	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.dot[aria-current] {
		background: oklch(95% 0.01 321);
		color: oklch(24% 0.031 311);
	}

	.dots {
		display: none;
	}

	.stage > * {
		font-size: var(--text-body-size);
	}

	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.caption {
		margin: 0;
		max-inline-size: 60rem;
	}

	/* The frame is the containing block of every fixed part of the app, so a drawer opens under the bar and not over it. */
	.frame {
		position: relative;
		flex: 1 1 auto;
		min-block-size: 0;
		overflow: hidden;
		transform: translate(0);
	}

	.scroller {
		display: flex;
		flex-direction: column;
		block-size: 100%;
		overflow-y: auto;
		overflow-x: hidden;
	}

	.scroller :global(.shell header.side) {
		block-size: var(--frame-height);
	}

	.scroller :global(main) {
		--stage-block-size: calc(var(--frame-height) - 2 * var(--shell-ground));
	}

	/* Never a modal here: the bar above has to stay in reach at 320px. */
	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.scroller :global(dialog[aria-label]) {
		--drawer-full-width: 0;
	}

	/* tokens:ignore -- the width at which every step number fits. */
	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	@container prototype-stage (min-inline-size: 56rem) {
		.dots {
			display: flex;
		}

		.count {
			display: none;
		}
	}
</style>
