<script module lang="ts">
	/**
	 * The id a group's own option carries (`id="{name}-{option.value}"`
	 * below) -- exported so a caller building a `FormError`'s `targetId`
	 * for this group's first option (#1228: `InvoiceSection`'s Method,
	 * `OfferSection`'s Doula, the same trick `endingReasonFieldId` uses on
	 * the Engagement detail page) constructs the same string this
	 * component does, rather than a third hand-rolled copy of the
	 * template literal agreeing with it by coincidence.
	 */
	export function radioFieldId(name: string, value: string): string {
		return `${name}-${value}`;
	}
</script>

<script lang="ts" generics="T extends string">
	import type { Snippet } from 'svelte';
	import ChoiceGroup from './ChoiceGroup.svelte';

	interface Option<T> {
		value: T;
		label: string;
		/*
		 * The consequence of choosing this option, in the reader's words --
		 * GOV.UK's radio hint. Added on #464 for the intake duplicate
		 * check (#432): that page offers the Practice's existing Clients as
		 * options, and a name alone cannot tell two Sarahs apart. The
		 * history and what picking her will do belong to the option, not to
		 * the group, so a `label` string could not carry them.
		 */
		/*
		 * Several lines when the history and the consequence are two
		 * separate things to read (#2143): each starts on its own line,
		 * and together they are still the one hint the radio is described
		 * by.
		 */
		description?: string | readonly string[];
		/*
		 * GOV.UK's conditional reveal (#2043, #2035): what this answer asks
		 * next, drawn under the option only while it is the chosen one. The
		 * approval screen's refusal reason and `/accept-invite`'s email and
		 * password are the two consumers. Mounted only while chosen, so a
		 * field under an answer she did not pick is not on the page at all
		 * -- nothing hidden is left to point `aria-controls` at.
		 */
		conditional?: Snippet;
	}

	interface Properties<T> {
		/*
		 * Optional, like `FormPage`'s (#425), and for the same reason: a
		 * question page makes the group's name the page's own <h1>
		 * (#464), so the Template already owns the <fieldset> and its
		 * <legend>. A second one here would nest fieldsets and announce
		 * the question twice.
		 */
		legend?: string;
		/* GOV.UK's hint for the question itself, under the legend (#1590).
		   Only drawn with a legend: without one the Template owns the
		   question and its hint. */
		hint?: string;
		name?: string;
		/* `readonly`: the group only reads its options, and a caller
		   handing it a shared constant (`EMPLOYMENT_TYPE_LABELS`, #262)
		   should not have to copy the array to pass it. */
		options: readonly Option<T>[];
		/* `undefined` selects nothing: GOV.UK's Radios guidance asks for no
		   pre-selected option on a question (#1590). */
		value: T | undefined;
		onChange: (value: T) => void;
		/*
		 * The refusal for this group, in the reader's words. GOV.UK asks
		 * for the message twice -- once in the error summary at the top of
		 * the page, and again against the control itself -- because a
		 * summary alone leaves a reader who has scrolled past it with
		 * nothing to act on. `LabeledField` already carries an `error` for
		 * a single input; a radio group needs its own, since the message
		 * belongs to the question rather than to any one option. Announced
		 * by role="alert", so it reaches a screen reader whether or not a
		 * legend gave it a <fieldset> to be described by.
		 */
		error?: string;
		/*
		 * The answers side by side, wrapping onto a further line only where
		 * the row runs out: GOV.UK's inline radios, for a few short answers.
		 * The Invoices list's filter (#2746) is the consumer: three views on
		 * the bar's switches row, beside their legend, where three stacked
		 * rows put its first Invoice below a phone's first screen. Not for
		 * answers with a hint or a
		 * conditional reveal, which need the row's width.
		 */
		isInline?: boolean;
		/*
		 * With `isInline`: links that follow the answers on the same wrapping row,
		 * so where the answers take two lines they fill the second line's empty
		 * end rather than taking a third (the Schedule's Earlier and Later). They
		 * are not answers: the group's value is the radios'.
		 */
		trailing?: Snippet;
		/*
		 * GOV.UK's small radios (#3101): a circle 0.6 of a text input's height and
		 * a tighter gap to the words, for the dense row of controls in a filter
		 * bar and nowhere else. A form answer, the payment method included, is
		 * drawn at the regular size. Each label still stands the full target tall.
		 */
		size?: 'regular' | 'small';
	}

	const generatedName = $props.id();

	let { legend, hint, name = generatedName, options, value, onChange, error, isInline = false, trailing, size = 'regular' }: Properties<T> = $props();
</script>

{#snippet radios()}
	{#if isInline}
		<div class="cluster-l inline {size}">
			{@render choices()}
			{@render trailing?.()}
		</div>
	{:else}
		<div class="stack-l stacked {size}">
			{@render choices()}
		</div>
	{/if}
{/snippet}

{#snippet choices()}
		{#each options as option (option.value)}
			<div class="choice">
				<!--
					A two-track grid, not cluster-l (#1596): cluster-l is
					flex-wrap, and a flex row that cannot hold both items drops
					the whole label to a line of its own, under a radio that
					then reads as belonging to nobody. The same defect and the
					same answer as LabeledField's inline orientation (#510).
					Found on the Start work form at 320px, where a Doula's
					double-barreled name is the label.

					The <label> wraps the radio rather than pointing at it
					(#1518): the circle, the gap beside it and the text are
					then one click target, the whole row, with no CSS to
					stretch a hit area over the gap the way GOV.UK has to.
				-->
				<label class="option" class:invalid={error !== undefined}>
					<input
						type="radio"
						id="{name}-{option.value}"
						{name}
						value={option.value}
						checked={option.value === value}
						aria-describedby={option.description ? `${name}-${option.value}-hint` : undefined}
						onchange={() => onChange(option.value)}
					/>
					<span class="text">{option.label}</span>
				</label>
				{#if option.description}
					<!-- One line, so no whitespace lands in the hint's text. -->
					<p id="{name}-{option.value}-hint" class="description">{#if typeof option.description === 'string'}{option.description}{:else}{#each option.description as line, index (index)}<span class="line">{line}</span>{/each}{/if}</p>
				{/if}
			</div>
			<!--
				A sibling of the choice, not inside it: the choice's second
				track ends where the label's text ends (#1518), which would
				squeeze a field to the label's width, and the <label> around
				the radio cannot hold a field's own <label>.
			-->
			{#if option.conditional && option.value === value}
				<div class="conditional">
					{@render option.conditional()}
				</div>
			{/if}
		{/each}
{/snippet}

<ChoiceGroup {legend} {hint} {error} {name}>
	{@render radios()}
</ChoiceGroup>

<style>
	@layer components {
		/*
		 * The control takes its own width and the label takes what it
		 * needs of the rest, wrapping inside its column. The `0` minimum:
		 * a track's automatic minimum is the label's longest word, which
		 * is what would push a long unbroken name past the edge. The
		 * `max-content` maximum, not `1fr` (#1518): the label is the click
		 * target, and on a wide screen a `1fr` track made the empty space
		 * far to the right of "No Doula yet" select it too. GOV.UK ends
		 * the target where the text ends.
		 */
		/* Inline answers wrap close, each keeping its own target: the label
		   stands the full target tall whatever size the circle is drawn at (`size`). */
		.inline {
			gap: var(--space-related);
			row-gap: var(--space-1);
			align-items: center;
		}

		.stacked {
			gap: var(--space-5);
		}

		.inline .option,
		.small .option {
			min-block-size: var(--hit-target-min);
			align-items: center;
		}

		/* Set here and never by a caller: a bar's cascade of its own small
		   choices does not reach a group that did not ask for it. */
		.regular {
			--choice-size: var(--choice-size-regular);
			--choice-gap: var(--choice-gap-regular);
		}

		.small {
			--choice-size: var(--choice-size-small);
			--choice-gap: var(--choice-gap-small);
		}

		.choice {
			display: grid;
			grid-template-columns: auto minmax(0, max-content);
			/* Or the free space goes to the `auto` track, and the text
			   is pushed to the far edge. */
			justify-content: start;
			column-gap: var(--choice-gap);
		}

		/* The label takes both tracks of its choice through a subgrid, so
		   the hint below can sit in the second track, under the label's
		   text, with no arithmetic copied from the circle's size (#1518). */
		.option {
			display: grid;
			grid-column: 1 / -1;
			grid-template-columns: subgrid;
			align-items: start;
			cursor: pointer;
		}

		/*
		 * Centered on the label's first line, whatever size the type scale
		 * gives the text (#1518): the text is pushed down by half of what
		 * the circle is taller than one line. A label that wraps keeps
		 * its first line level with the circle and grows downward.
		 */
		.text {
			padding-block: calc((var(--hit-target-min) - 1lh) / 2);
			overflow-wrap: anywhere;
		}

		/*
		 * GOV.UK's radio, drawn on the real <input> (#1518). The browser's
		 * own circle is about 13px whatever the text beside it, and sits
		 * high against the line. This is GOV.UK's proportion: a circle the
		 * height of a text input, a 2px ring, and a dot half the circle's
		 * width. The dot is the content box painted in the ring's color,
		 * with the padding as the gap between them, so no pseudo-element
		 * is needed on an element that engines do not all give one to.
		 */
		input {
			appearance: none;
			inline-size: var(--choice-size);
			block-size: var(--choice-size);
			/* Never smaller than the text beside it. A radio with
			   `appearance: none` has no size of its own, so a page that
			   somehow lacked the tokens -- a unit spec mounting this
			   without tokens.css is one -- would get a circle of nothing
			   that nobody could see or press. tokens:ignore -- `1em` is the
			   text's own size, a floor and not a design value. */
			min-inline-size: 1em;
			min-block-size: 1em;
			margin: calc((var(--hit-target-min) - var(--choice-size)) / 2) 0;
			padding: calc(var(--choice-size) / 4 - var(--border-active));
			border: var(--border-active) solid var(--color-outline);
			border-radius: var(--radius-pill);
			background-color: var(--color-surface-bright);
			background-clip: content-box;
			cursor: pointer;
		}

		input:checked {
			border-color: var(--color-primary);
			background-color: var(--color-primary);
		}

		/* GOV.UK's hover: a soft halo, so the row under the pointer is
		   plain without borrowing the focus ring's or the error's color. */
		.option:hover input:not(:disabled) {
			box-shadow: 0 0 0 var(--space-2) var(--color-outline-variant);
		}

		/* The same ring every other control draws (#452). */
		input:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		/* A refused group: each unchosen ring in the error color, the way
		   TextInput turns its border, beside the message above. A chosen
		   one keeps its own color: the refusal belongs to the question,
		   as GOV.UK marks the group, and a choice is usually its answer. */
		.invalid input:not(:checked) {
			border-color: var(--color-error);
		}

		/*
		 * GOV.UK has no disabled radio, and no caller disables one (#1432
		 * leaves out a question with one answer instead), so there is no
		 * prop for it. A <fieldset disabled> around a form can still reach
		 * these inputs, so they look it: dimmed the way TextInput is.
		 */
		.option:has(input:disabled) {
			cursor: not-allowed;
			opacity: var(--opacity-disabled);
		}

		input:disabled {
			cursor: not-allowed;
		}

		/*
		 * Windows High Contrast drops the painted background, which would
		 * leave a checked radio without its dot. The system's own radio is
		 * drawn in the system's own colors, so it is handed back there.
		 */
		@media (forced-colors: active) {
			input {
				appearance: auto;
				padding: 0;
			}
		}

		/*
		 * Quieter than the label it belongs to, and in the label's own
		 * track so it reads as part of that option rather than as the
		 * next one -- the same treatment `LabeledField` gives a hint, which
		 * is the same job.
		 */
		.description {
			grid-column: 2;
			margin: var(--space-1) 0 0;
			color: var(--color-on-surface-muted);
			font-size: var(--text-body-sm-size);
		}

		.line {
			display: block;
		}

		/*
		 * GOV.UK's conditional: a rule down from the middle of the chosen
		 * circle, and what the answer asks next indented beside it, so it
		 * reads as belonging to that option and not as the next question.
		 * The rule starts under the circle's center whatever its size.
		 */
		.conditional {
			margin-inline-start: calc((var(--choice-size) - var(--border-active)) / 2);
			padding-inline-start: calc(var(--choice-gap) + (var(--choice-size) - var(--border-active)) / 2);
			border-inline-start: var(--border-active) solid var(--color-outline-variant);
		}
	}
</style>
