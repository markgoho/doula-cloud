<script lang="ts">
	/*
	 * The dates a screen shows and one step each way (#3669, #3682): On call and
	 * the Schedule draw it the same. Each arrow is a link to the dates it leads
	 * to, so a shared link and a new tab work, and a press that the screen
	 * handles itself calls `onStep`. An arrow with nowhere to go stays in the
	 * tab order, `aria-disabled`.
	 */
	import Icon from '#lib/components/atoms/Icon.svelte';

	interface Step {
		href: string;
		label: string;
		/**
		There is nowhere to go that way.
		*/
		isDisabled?: boolean;
	}

	interface Properties {
		/**
		The dates shown, said in a few words.
		*/
		dates: string;
		/**
		Names the group.
		*/
		label: string;
		earlier: Step;
		later: Step;
		onStep: (event: MouseEvent, direction: 'earlier' | 'later') => void;
		/**
		The dates' own element, which a screen focuses when what held focus is gone.
		*/
		datesElement?: HTMLElement;
	}

	let { dates, label, earlier, later, onStep, datesElement = $bindable() }: Properties = $props();
</script>

<div class="stepper" role="group" aria-label={label}>
	<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the stepper's arrow is a link that stays in the tab order while it is aria-disabled, which the Link atom has no state for -->
	<a
		class="arrow"
		href={earlier.href}
		aria-disabled={earlier.isDisabled ? 'true' : undefined}
		aria-label={earlier.label}
		onclick={(event) => onStep(event, 'earlier')}><Icon name="caret-left" size={20} /></a
	>
	<span class="dates" role="status" tabindex="-1" bind:this={datesElement}>{dates}</span>
	<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the stepper's arrow stays in the tab order while it is aria-disabled, a state the Link atom has none for -->
	<a
		class="arrow"
		href={later.href}
		aria-disabled={later.isDisabled ? 'true' : undefined}
		aria-label={later.label}
		onclick={(event) => onStep(event, 'later')}><Icon name="caret-right" size={20} /></a
	>
</div>

<style>
	@layer components {
		.stepper {
			display: inline-flex;
			align-items: center;
			max-inline-size: 100%;
			border-radius: var(--radius-pill);
			background-color: var(--color-surface-container-high);
		}

		.arrow {
			display: grid;
			place-items: center;
			inline-size: var(--hit-target-min);
			block-size: var(--hit-target-min);
			border-radius: var(--radius-pill);
			color: var(--color-on-surface);
		}

		.arrow:hover {
			background-color: var(--color-surface-container-highest);
		}

		.arrow[aria-disabled='true'] {
			opacity: var(--opacity-disabled);
			cursor: default;
		}

		.arrow:focus-visible,
		.dates:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.dates {
			/* tokens:ignore -- the dates' least width, so a range never wraps and the arrows keep their place */
			min-inline-size: 9.6em;
			padding-inline: var(--space-1);
			font-weight: var(--font-weight-semibold);
			text-align: center;
			white-space: nowrap;
		}
	}
</style>
