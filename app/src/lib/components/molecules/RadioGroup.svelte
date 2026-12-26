<script module lang="ts">
	export { radioFieldId } from './RadioGroup.types.js';
</script>

<script lang="ts" generics="T extends string">
	import { tick, type Snippet } from 'svelte';
	import ChoiceGroup from './ChoiceGroup.svelte';
	import FindField from './FindField.svelte';
	import JoinedChoices from './JoinedChoices.svelte';
	import { MOST_CHOICES_SHOWN } from '../../severalOf.js';
	import { radioFieldId, wordsOf } from './RadioGroup.types.js';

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
		/*
		 * The id a refusal points at: the first answer takes it, or the box the
		 * answers are typed in.
		 */
		fieldId?: string;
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
		 * Names the box that finds an answer, "Find a Doula", where the answers can
		 * be more than five (ADR-0089). Every radio stays in the page, and those
		 * that do not match are hidden, so the arrow keys pass over them and an
		 * answer kept through a reload finds its radio.
		 */
		findLabel?: string;
		/*
		 * What stands before an answer's words: a mark that shows what the words
		 * already say, such as a color beside its name.
		 */
		lead?: Snippet<[T]>;
	}

	const generatedName = $props.id();

	let { legend, isLegendHidden = false, hint, fieldId, name = fieldId ?? generatedName, options, value, onChange, error, isInline = false, findLabel, lead }: Properties<T> = $props();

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

	const isFind = $derived(findLabel !== undefined && options.length > MOST_CHOICES_SHOWN);
	let typed = $state('');
	const wanted = $derived(wordsOf(typed));

	// A long fixed list, such as the states, starts with none of it drawn: its first five help nobody.
	const mostListedUntyped = 20;
	const matches = $derived.by(() => {
		if (wanted.length === 0) return options.length > mostListedUntyped ? [] : options;
		return options.filter(({ label }) => {
			const words = wordsOf(label);
			return wanted.every((start) => words.some((word) => word.startsWith(start)));
		});
	});
	const drawn = $derived(new Set([value, ...matches.slice(0, MOST_CHOICES_SHOWN).map((option) => option.value)]));
	const isAnyDrawn = $derived(!isFind || options.some((option) => drawn.has(option.value)));
	const found = $derived.by(() => {
		if (wanted.length > 0 && matches.length === 0) return 'No match';
		const left = matches.filter((option) => !drawn.has(option.value)).length;
		return left > 0 ? `${left} more` : '';
	});

	/*
	 * Enter in the box never sends the form: it picks the one answer left, if there is one.
	 */
	function pickOnly(event: KeyboardEvent) {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		if (wanted.length > 0 && matches.length === 1) onChange(matches[0]!.value);
	}

	const longestShortAnswer = 20;
	const isRow = $derived(
		isInline ||
			(options.length <= MOST_CHOICES_SHOWN && options.every((option) => !option.description && !option.conditional && option.label.length <= longestShortAnswer))
	);
</script>

{#snippet choices()}
	{#each options as option, index (option.value)}
		<div class="part" class:led={lead !== undefined} hidden={isFind && !drawn.has(option.value)}>
			{#if lead}<span class="lead">{@render lead(option.value)}</span>{/if}
			<label class="option">
				<input
					type="radio"
					id={!isFind && fieldId && index === 0 ? fieldId : radioFieldId(name, option.value)}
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
				<p id="{name}-{option.value}-hint" class="description">{#if typeof option.description === 'string'}{option.description}{:else}{#each option.description as line, place (place)}<span class="line">{line}</span>{/each}{/if}</p>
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
	{#if isFind}
		<div class="find" role="presentation" onkeydown={pickOnly}>
			<FindField id={fieldId} errorId={error ? `${name}-error` : undefined} label={findLabel!} value={typed} onInput={(words) => (typed = words)} />
		</div>
	{/if}
	<div hidden={!isAnyDrawn}>
		<JoinedChoices {isRow} invalid={error !== undefined}>
			{@render choices()}
		</JoinedChoices>
	</div>
	{#if isFind}
		<p class="found" role="status">{found}</p>
	{/if}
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

		.find {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-label) var(--space-3);
			margin-block-end: var(--space-2);
		}

		.found {
			margin: 0;
			color: var(--color-on-surface-muted);
			font-size: var(--text-body-sm-size);
		}

		.found:not(:empty) {
			margin-block-start: var(--space-label);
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
