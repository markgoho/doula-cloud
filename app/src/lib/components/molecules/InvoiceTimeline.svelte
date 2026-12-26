<script lang="ts">
	/*
	 * What happens to one Invoice, day by day (#3299): down the side in a narrow
	 * place and across the top in a wide one. A reminder still to come is a check
	 * box on the line, and today's is a button.
	 */
	import Icon from '#lib/components/atoms/Icon.svelte';
	import type { InvoiceStep } from '#lib/invoiceSteps.js';

	interface Properties {
		label: string;
		steps: readonly InvoiceStep[];
		/**
		The Practice's day today, up to which the line is drawn solid.
		*/
		today: string;
		/**
		Resolves to whether the change was saved; the check box goes back where it was not.
		*/
		onTurn: (timing: NonNullable<InvoiceStep['timing']>, isOn: boolean) => Promise<boolean>;
		onRemindNow: () => void;
		isBusy?: boolean;
	}

	let { label, steps, today, onTurn, onRemindNow, isBusy = false }: Properties = $props();

	async function turn(box: HTMLInputElement, timing: NonNullable<InvoiceStep['timing']>) {
		const isOn = box.checked;
		if (!(await onTurn(timing, isOn))) box.checked = !isOn;
	}
</script>

{#snippet face(step: InvoiceStep)}
	<span class="node"><Icon name={step.timing && step.state === 'off' ? 'plus' : step.icon} size={16} /></span>
	<span class="words"><span class="day">{step.dayWords}</span> <span class="what">{step.label}</span></span>
{/snippet}

<div class="room">
	<ol aria-label={label}>
		{#each steps as step, index (step.key)}
			<li class={step.state} class:now={step.isRemindNow} class:due={step.key === 'due'} class:reached={(steps[index + 1]?.day ?? '9') <= today}>
				{#if step.timing}
					<label class="face press">
						<!-- The whole step is the check box, its icon and words included, which Checkbox's own row can't be. -->
						<!-- eslint-disable-next-line svelte/no-restricted-html-elements -->
						<input
							type="checkbox"
							checked={step.state === 'next'}
							disabled={isBusy}
							aria-label="Email a reminder {step.dayWords}{step.timing === 'after' ? ', if unpaid' : ''}"
							onchange={(event) => void turn(event.currentTarget, step.timing!)}
						/>
						{@render face(step)}
					</label>
				{:else if step.isRemindNow}
					<!-- A step on the line, drawn as its neighbors are, not a Button's pill. -->
					<!-- eslint-disable-next-line svelte/no-restricted-html-elements -->
					<button class="face press" type="button" aria-label="Email a reminder now" disabled={isBusy} onclick={onRemindNow}>{@render face(step)}</button>
				{:else}
					<span class="face">{@render face(step)}</span>
				{/if}
			</li>
		{/each}
	</ol>
</div>

<style>
	@layer components {
		.room {
			container-type: inline-size;
			min-inline-size: 0;
		}

		ol {
			font-size: var(--text-body-size);
			display: grid;
			min-inline-size: 0;
			margin: 0;
			padding: 0;
			list-style: none;
		}

		li {
			/* tokens:ignore -- the icon with room around it, the same at every width. */
			--node: 2rem;
			position: relative;
			min-inline-size: 0;
		}

		.face {
			position: relative;
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			align-items: center;
			gap: var(--space-3);
			inline-size: 100%;
			min-block-size: var(--hit-target-min);
			padding: 0;
			border: 0;
			background: none;
			color: inherit;
			font: inherit;
			text-align: start;
		}

		.node {
			position: relative;
			z-index: 1;
			display: grid;
			place-items: center;
			box-sizing: border-box;
			inline-size: var(--node);
			block-size: var(--node);
			border: var(--border-active) solid var(--color-primary);
			border-radius: 50%;
			background-color: var(--color-surface-bright);
			color: var(--color-primary);
		}

		.words {
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.day {
			font-weight: var(--font-weight-semibold);
			font-variant-numeric: tabular-nums;
		}

		.what {
			color: var(--color-on-surface-variant);
		}

		/* The line from this day to the next: dotted ahead, solid behind. */
		li:not(:last-child)::after {
			content: '';
			position: absolute;
			inset-inline-start: calc((var(--node) - var(--border-active)) / 2);
			inset-block: 50% -50%;
			border-inline-start: var(--border-active) dotted var(--color-outline);
		}

		li.reached:not(:last-child)::after {
			border-inline-start: var(--border-active) solid var(--color-primary);
		}

		.done .node {
			background-color: var(--color-primary);
			color: var(--color-on-primary);
		}

		.due .node {
			border-color: var(--color-on-surface);
			color: var(--color-on-surface);
			background-color: var(--color-surface-bright);
		}

		.late .node {
			border-color: var(--color-error);
			background-color: var(--color-error);
			color: var(--color-on-error);
		}

		.late :is(.day, .what) {
			color: var(--color-error);
		}

		.paid .node {
			border-color: var(--color-status);
			background-color: var(--color-status);
			color: var(--color-surface-bright);
		}

		.off .node {
			border-style: dashed;
			border-color: var(--color-outline);
			color: var(--color-on-surface-muted);
		}

		.off:not(.now) .words {
			color: var(--color-on-surface-muted);
		}

		.off:not(.now) .day {
			font-weight: var(--font-weight-normal);
		}

		.press {
			cursor: pointer;
		}

		.press:has(:disabled),
		.press:disabled {
			cursor: progress;
		}

		.press:hover .node {
			background-color: var(--color-surface-container-highest);
		}

		.press:is(:has(:focus-visible), :focus-visible) {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
			border-radius: var(--radius-chart);
		}

		/* The whole step is the check box, so the day and the words are its target too. */
		input {
			position: absolute;
			inset: 0;
			z-index: 2;
			inline-size: 100%;
			block-size: 100%;
			margin: 0;
			opacity: 0;
			cursor: inherit;
		}

		.now .what {
			color: var(--color-primary);
			text-decoration: underline;
			text-underline-offset: var(--link-underline-offset);
		}

		@container (min-width: 34rem) {
			ol {
				grid-auto-columns: minmax(0, 1fr);
				grid-auto-flow: column;
			}

			.face {
				grid-template-columns: 1fr;
				justify-items: start;
				align-content: start;
				gap: var(--space-1);
				block-size: 100%;
			}

			.words {
				display: grid;
				padding-inline-end: var(--space-2);
			}

			li:not(:last-child)::after {
				inset-inline: var(--node) 0;
				inset-block: calc((var(--node) - var(--border-active)) / 2) auto;
				border-inline-start: 0;
				border-block-start: var(--border-active) dotted var(--color-outline);
			}

			li.reached:not(:last-child)::after {
				border-inline-start: 0;
				border-block-start: var(--border-active) solid var(--color-primary);
			}
		}

		@media (forced-colors: active) {
			.node {
				border-color: CanvasText;
			}
		}
	}
</style>
