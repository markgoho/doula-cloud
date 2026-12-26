<script module lang="ts">
	export { checkboxFieldId } from './CheckboxGroup.types.js';
	import { checkboxFieldId } from './CheckboxGroup.types.js';
</script>

<script lang="ts" generics="T extends string">
	/*
	 * GOV.UK's Checkboxes (#2014): a question, an optional hint under it,
	 * one option per line, an optional hint under each option, and one
	 * refusal for the whole group. It was hand-rolled three times --
	 * ClientFieldAnswers' multi-select, MembershipFields' Roles, and
	 * PlanInstanceForm's multi-select, the last as a browser-boxed
	 * fieldset with the options run together on one line. `RadioGroup` is
	 * the sibling: the same props, the same markup, the same spacing, so
	 * the two kinds of question on one form read as one product.
	 */
	import type { HTMLInputAttributes } from 'svelte/elements';
	import type { ErrorLink } from '../../formErrors.js';
	import Checkbox from '../atoms/Checkbox.svelte';
	import ChoiceGroup from './ChoiceGroup.svelte';

	interface Option<T> {
		value: T;
		label: string;
		/* What choosing this option means, in the reader's words --
		   GOV.UK's checkbox hint, as `RadioGroup`'s `description` is. */
		description?: string;
	}

	interface Properties<T> {
		/* Optional for the reason `RadioGroup`'s is: a question page's
		   Template may own the fieldset and its legend already. */
		legend?: string;
		/* The legend names the group for a screen reader only, where a
		   heading beside it already asks the question. */
		isLegendHidden?: boolean;
		/* GOV.UK's hint for the question itself, under the legend. Only
		   drawn with a legend, as `RadioGroup`'s is. */
		hint?: string;
		name?: string;
		options: readonly Option<T>[];
		/* The chosen values. Empty chooses nothing: a checkbox question
		   opens with nothing ticked unless an answer is stored. */
		value: readonly T[];
		/* Every chosen value after the change, in the options' own order,
		   so the same set always reads the same way whatever order the
		   boxes were ticked in. A stored value no option offers any more
		   -- a Practice that took an option out of its own question -- is
		   kept, after the rest, rather than lost to an unrelated tick. */
		onChange: (value: T[]) => void;
		/* The refusal for the group, which belongs to the question rather
		   than to any one box -- GOV.UK's position, under the legend. */
		error?: string;
		errorLinks?: readonly ErrorLink[];
		/*
		Whose data this is, handed to every box (#469).
		*/
		autocomplete?: HTMLInputAttributes['autocomplete'];
		/*
		Equal columns that fit the room, for a long run of short answers (fourteen days): two to a line in a narrow column, more in a wide one, and never one ragged line.
		*/
		isGrid?: boolean;
	}

	const longestShortAnswer = 20;

	const generatedName = $props.id();

	let { legend, isLegendHidden = false, hint, name = generatedName, options, value, onChange, error, errorLinks, autocomplete, isGrid = false }: Properties<T> = $props();

	const isRow = $derived(!isGrid && options.every((option) => !option.description && option.label.length <= longestShortAnswer));

	function toggle(option: T, isChosen: boolean) {
		const offered = options.map((entry) => entry.value);
		const chosen = offered.filter((entry) => (entry === option ? isChosen : value.includes(entry)));
		onChange([...chosen, ...value.filter((entry) => !offered.includes(entry))]);
	}
</script>

{#snippet boxes()}
	<div class="boxes" class:row={isRow} class:grid={isGrid}>
		{#each options as option (option.value)}
			<div class="box">
				<label class="option" class:described={Boolean(option.description)}>
					<Checkbox
						id={checkboxFieldId(name, option.value)}
						{name}
						checked={value.includes(option.value)}
						invalid={error !== undefined}
						namedBy={option.description ? `${name}-${option.value}-text` : undefined}
						describedBy={option.description ? `${name}-${option.value}-hint` : undefined}
						onChange={(isChosen) => toggle(option.value, isChosen)}
						{autocomplete}
					/>
					<span class="words">
						<span id="{name}-{option.value}-text" class="text">{option.label}</span>
						{#if option.description}
							<span id="{name}-{option.value}-hint" class="description">{option.description}</span>
						{/if}
					</span>
				</label>
			</div>
		{/each}
	</div>
{/snippet}

<ChoiceGroup {legend} {isLegendHidden} {hint} {error} {errorLinks} {name}>
	{@render boxes()}
</ChoiceGroup>

<style>
	@layer components {
		.boxes {
			display: flex;
			flex-direction: column;
			gap: var(--space-2);
		}

		.boxes.row {
			flex-direction: row;
			flex-wrap: wrap;
		}

		/*
		 * Each answer is its own gray pill with its check square always
		 * drawn, so nothing moves when one is pressed: the chosen one takes
		 * the page's surface and a 2px ring inside its edge, as the chosen
		 * part of a `JoinedChoices` track does, and the square is ticked.
		 * The label fills the whole box, so the whole box is the target.
		 */
		.box {
			display: flex;
			border-radius: calc(var(--hit-target-min) / 2);
			background-color: var(--color-surface-container-high);
			color: var(--color-on-surface-variant);
			font-weight: var(--font-weight-medium);
		}

		.boxes.grid {
			display: grid;
			/* tokens:ignore -- the narrowest box that holds a whole day ("Wed May 30", the widest at 92px in the real font) beside its check square; two fit a 320px drawer. */
			grid-template-columns: repeat(auto-fill, minmax(min(100%, 8.25rem), 1fr));
		}

		.boxes.grid .box {
			inline-size: auto;
			max-inline-size: none;
		}

		.boxes.grid .option {
			gap: var(--space-2);
			padding-inline: var(--space-2) var(--space-1);
		}

		.boxes.grid .text {
			white-space: nowrap;
		}

		.boxes:not(.row):not(.grid) .box {
			inline-size: 100%;
			max-inline-size: calc(52 * var(--digit-width));
		}

		.box:hover {
			background-color: var(--color-surface-container-highest);
			color: var(--color-on-surface);
		}

		.box:has(:global(:checked)) {
			background-color: var(--color-surface-bright);
			color: var(--color-on-surface);
			box-shadow: inset 0 0 0 var(--border-active) var(--color-primary);
		}

		.box:has(:global(:disabled)) {
			cursor: not-allowed;
			opacity: var(--opacity-disabled);
		}

		.option {
			display: flex;
			flex: 1;
			align-items: center;
			gap: var(--space-3);
			min-inline-size: 0;
			min-block-size: var(--hit-target-min);
			padding: var(--space-2) var(--space-4) var(--space-2) var(--space-3);
			cursor: pointer;
		}

		.option.described {
			align-items: flex-start;
		}

		.option.described :global(input) {
			margin-block: calc((1lh - var(--choice-size)) / 2);
		}

		.words {
			display: grid;
			min-inline-size: 0;
		}

		.box:has(:global(:focus-visible)) {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.option :global(input:focus-visible) {
			outline: none;
		}

		.text {
			overflow-wrap: anywhere;
		}

		.description {
			margin: 0;
			font-size: var(--text-body-sm-size);
			font-weight: var(--font-weight-normal);
		}

		@media (forced-colors: active) {
			.box:has(:global(:checked)) {
				outline: var(--border-active) solid Highlight;
				outline-offset: calc(-1 * var(--border-active));
			}
		}
	}
</style>
