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
	import { tick, type Snippet } from 'svelte';
	import ChoiceGroup from './ChoiceGroup.svelte';
	import JoinedChoices from './JoinedChoices.svelte';

	interface Option<T> {
		value: T;
		label: string;
		/*
		 * The consequence of choosing this option, in the reader's words --
		 * GOV.UK's radio hint (#464). Several lines when the history and the
		 * consequence are two separate things to read (#2143): each starts on
		 * its own line, and together they are still the one hint the radio is
		 * described by.
		 */
		description?: string | readonly string[];
		/*
		 * GOV.UK's conditional reveal (#2043, #2035): what this answer asks
		 * next, drawn under the option, inside the box, only while it is the
		 * chosen one. Mounted only while chosen, so a field under an answer
		 * not picked is not on the page at all.
		 */
		conditional?: Snippet;
		/*
		 * An answer that is not on offer, with its reason in `description`. It
		 * stays focusable and announced as disabled, and pressing it changes nothing.
		 */
		isDisabled?: boolean;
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
		/*
		 * The legend is read aloud and not drawn, where the section says it.
		 */
		isLegendHidden?: boolean;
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
		 * The refusal for this group, in the reader's words, announced by
		 * role="alert" and drawn again against the box: GOV.UK asks for the
		 * message in the summary and against the control.
		 */
		error?: string;
		/*
		 * Forces the answers into one row. Without it, short answers with
		 * nothing under them sit in a row and the rest stack (#3670); a row
		 * that does not fit wraps inside the box.
		 */
		isInline?: boolean;
		/*
		 * What stands before an answer's words: a mark that shows what the words
		 * already say, such as a color beside its name.
		 */
		lead?: Snippet<[T]>;
	}

	const generatedName = $props.id();

	let { legend, isLegendHidden = false, hint, name = generatedName, options, value, onChange, error, isInline = false, lead }: Properties<T> = $props();

	/*
	 * The group is controlled: where the caller keeps the old answer (a change
	 * the server refused), the radio that was just pressed goes back.
	 */
	async function choose(input: HTMLInputElement, answer: T, isOffered: boolean) {
		if (isOffered) onChange(answer);
		await tick();
		if (answer === value) return;
		for (const radio of input.closest('.joined')!.querySelectorAll('input')) radio.checked = radio.value === value;
	}

	const longestShortAnswer = 20;
	const mostShortAnswers = 5;
	const isRow = $derived(
		isInline ||
			(options.length <= mostShortAnswers && options.every((option) => !option.description && !option.conditional && option.label.length <= longestShortAnswer))
	);
</script>

{#snippet choices()}
	{#each options as option (option.value)}
		<div class="part" class:led={lead !== undefined}>
			{#if lead}<span class="lead">{@render lead(option.value)}</span>{/if}
			<label class="option">
				<input
					type="radio"
					id="{name}-{option.value}"
					{name}
					value={option.value}
					checked={option.value === value}
					aria-describedby={option.description ? `${name}-${option.value}-hint` : undefined}
					aria-disabled={option.isDisabled ? 'true' : undefined}
					onchange={(event) => void choose(event.currentTarget, option.value, !option.isDisabled)}
				/>
				<span class="text">{option.label}</span>
			</label>
			{#if option.description}
				<!-- One line, so no whitespace lands in the hint's text. -->
				<p id="{name}-{option.value}-hint" class="description">{#if typeof option.description === 'string'}{option.description}{:else}{#each option.description as line, index (index)}<span class="line">{line}</span>{/each}{/if}</p>
			{/if}
			{#if option.conditional && option.value === value}
				<div class="conditional">
					{@render option.conditional()}
				</div>
			{/if}
		</div>
	{/each}
{/snippet}

<ChoiceGroup {legend} {isLegendHidden} {hint} {error} {name}>
	<JoinedChoices {isRow} invalid={error !== undefined}>
		{@render choices()}
	</JoinedChoices>
</ChoiceGroup>

<style>
	@layer components {
		/*
		 * The real radio stays: it covers its whole part, unseen, so the
		 * press, the arrow keys, Space and a screen reader all meet the
		 * native control. The part draws the choice (JoinedChoices).
		 */
		input {
			position: absolute;
			inset: 0;
			inline-size: 100%;
			block-size: 100%;
			margin: 0;
			opacity: 0;
			cursor: inherit;
		}

		.option {
			display: block;
		}

		.part.led {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			align-content: center;
			align-items: center;
			column-gap: var(--space-3);
		}

		.led > * {
			grid-column: 2;
		}

		.led > .lead {
			grid-column: 1;
			display: flex;
		}

		.led:has(.description) > .lead {
			grid-row: 1 / span 2;
		}

		.text {
			overflow-wrap: anywhere;
		}

		.description {
			margin: 0;
			color: var(--color-on-surface-muted);
			font-size: var(--text-body-sm-size);
			font-weight: var(--font-weight-normal);
			overflow-wrap: anywhere;
			pointer-events: none;
		}

		.part:has(:checked) .description {
			color: inherit;
		}

		.line {
			display: block;
		}

		/* Above the radio that covers the part, so its own fields take presses. */
		.conditional {
			position: relative;
			z-index: 1;
			margin-block-start: var(--space-2);
			color: var(--color-on-surface);
			font-weight: var(--font-weight-normal);
			text-align: start;
			cursor: auto;
		}
	}
</style>
