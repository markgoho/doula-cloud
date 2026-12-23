<script lang="ts">
	import type { HTMLSelectAttributes } from 'svelte/elements';
	import type { LabeledValue } from '#lib/roles.js';
	import type { InputWidth } from './TextInput.svelte';

	interface Properties {
		id?: string;
		name?: string;
		/*
		 * A bare string is both the stored value and the word shown for it,
		 * which is what every caller before the Practice-wide schedule
		 * (#263) needed. That screen's Doula filter is the first caller
		 * where the two differ: it stores a staff id and shows a person's
		 * name, and two Doulas at the same agency can share a name, so
		 * keying the option on the word would silently narrow to the wrong
		 * person. `LabeledValue` is `roles.ts`'s existing name for that
		 * pair -- the shape `RadioGroup` and the Roles checkboxes already
		 * take their options in -- rather than a second one invented here.
		 */
		options: readonly (string | LabeledValue)[];
		value?: string;
		placeholder?: string;
		disabled?: boolean;
		required?: boolean;
		invalid?: boolean;
		describedBy?: string;
		/*
		 * The only accessible name when a row has no wrapping LabeledField
		 * -- the two field editors' "Field type" in each row, whose visible
		 * name belongs to the row (#2017). The same recorded exception
		 * `TextInput` and `Textarea` take (#492); LabeledField remains the
		 * default.
		 */
		ariaLabel?: string;
		/*
		 * What was chosen, reported. `bind:value` remains how most callers
		 * read this atom; a caller rendering one select per entry in a
		 * loop -- a Practice's own field list (#466) -- has no separate
		 * variable to bind each one to, and the callback is the same shape
		 * `TextInput` and `Checkbox` already hand their callers.
		 */
		onChange?: (value: string) => void;
		/*
		 * Whose data this is, per docs/design/govuk-alignment.md: a WHATWG
		 * token on a field about the person filling the form in, "off" on
		 * a field about someone else (#469). A <select> is autofilled the
		 * same as an <input>, so it needs the same say; intake collecting
		 * a Practice's own questions ABOUT a Client (#466) is the first
		 * caller with one. Left undefined rather than defaulted, so a
		 * caller that forgets it gets the browser's own default rather
		 * than a false "off".
		 */
		autocomplete?: HTMLSelectAttributes['autocomplete'];
		/*
		 * How many characters the longest option holds, on the scale
		 * `TextInput` names and argues (#1216). A select narrower than its
		 * longest option cuts the chosen answer off, so the count is the
		 * longest label's, not a typical one's; unset is the whole column.
		 */
		width?: InputWidth;
		/*
		 * A filter's select, drawn as the chips beside it: a quiet tint and a
		 * round end, as wide as its own text. A form field keeps the box.
		 */
		pill?: boolean;
	}

	const uid = $props.id();

	let {
		id = uid,
		name,
		options,
		value = $bindable(''),
		placeholder,
		disabled = false,
		required = false,
		invalid = false,
		describedBy,
		ariaLabel,
		onChange,
		autocomplete,
		width,
		pill = false
	}: Properties = $props();

	/* One shape for the markup below, so the `{#each}` has no branch of its
	   own: a bare string is the pair whose value and label are the same. */
	const entries = $derived(
		options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option))
	);
</script>

<select
	{id}
	{name}
	bind:value
	onchange={(event) => onChange?.(event.currentTarget.value)}
	{disabled}
	{required}
	{autocomplete}
	aria-invalid={invalid}
	aria-describedby={describedBy}
	aria-label={ariaLabel}
	class:sized={width !== undefined}
	class:pill
	style:--input-chars={width}
>
	{#if placeholder}
		<option value="" disabled>{placeholder}</option>
	{/if}
	{#each entries as option (option.value)}
		<option value={option.value}>{option.label}</option>
	{/each}
</select>

<style>
	@layer components {
		/* The closed control is the same field every browser draws: white,
		   outlined, soft corners. The styled list below is added only where
		   it is supported and the main pointer is fine; a phone keeps its own
		   picker, and a browser without `base-select` keeps its own list. */
		select {
			/* Up to a reading measure, as `TextInput` and `Textarea`
			   are (#2158). */
			width: 100%;
			max-inline-size: var(--measure);
			min-block-size: var(--hit-target-min);
			padding: var(--space-2) var(--space-3);
			font-family: var(--font-family-base);
			font-size: var(--text-body-size);
			color: var(--color-on-surface);
			background-color: var(--color-surface-bright);
			border: var(--border-thin) solid var(--color-outline);
			border-radius: var(--radius-field);
		}

		/* `TextInput`'s formula, plus room for the picker icon beside the
		   text, so the longest option is not cut off by it. */
		select.sized {
			max-inline-size: calc(
				(var(--input-chars) + 1) * 1ch + var(--space-6) + var(--space-5) + 2 * var(--border-thin)
			);
		}

		/* A filter's select: the quiet tint of the chips beside it. */
		select.pill {
			inline-size: auto;
			min-inline-size: 0;
			max-inline-size: 100%;
			padding-inline: var(--space-4);
			font-weight: var(--font-weight-medium);
			color: var(--color-on-surface-variant);
			background-color: var(--color-surface-container-high);
			border-color: transparent;
			border-radius: var(--radius-pill);
		}

		/* A name still being read keeps the room of one, so the row does not
		   wrap or move when it arrives. */
		select.pill:has(option:checked:empty) {
			min-inline-size: min(100%, 12ch + 2 * var(--space-4));
			min-block-size: max(var(--hit-target-min), 1lh + 2 * var(--space-2) + 2 * var(--border-thin));
		}

		select.pill:hover {
			background-color: var(--color-surface-container-highest);
		}

		select:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		select[aria-invalid='true'] {
			border-color: var(--color-error);
			box-shadow: inset 0 0 0 var(--border-thin) var(--color-error);
		}

		select:disabled {
			opacity: var(--opacity-disabled);
			cursor: not-allowed;
		}

		/* Customizable <select> (`appearance: base-select`) is Chrome and Edge
		   135+ and Safari 27+. Where the main pointer is a finger the phone's
		   own picker is better than any list drawn here, so the opt-in waits
		   for `pointer: fine`. The control then takes the width of its box
		   rather than of its longest option, which is why `width` states one. */
		@media (pointer: fine) {
			@supports (appearance: base-select) {
				select,
				select::picker(select) {
					appearance: base-select;
				}

				select {
					display: flex;
					align-items: center;
					justify-content: space-between;
					gap: var(--space-3);
				}

				select.pill {
					display: inline-flex;
				}

				select::picker-icon {
					content: '';
					flex: none;
					/* tokens:ignore -- the drawn chevron: its box, stroke and
					   nudge are one shape and move with nothing else. */
					inline-size: 0.5rem;
					block-size: 0.5rem;
					border: solid currentColor;
					border-width: 0 var(--border-active) var(--border-active) 0;
					rotate: 45deg;
					translate: 0 -0.15rem;
				}

				select:open::picker-icon {
					rotate: 225deg;
					/* tokens:ignore -- the chevron's nudge, as above. */
					translate: 0 0.15rem;
				}

				select::picker(select) {
					margin-block-start: var(--space-1);
					padding: var(--space-2);
					min-inline-size: anchor-size(width);
					color: var(--color-on-surface);
					background-color: var(--color-surface-bright);
					border: var(--border-thin) solid var(--color-outline-variant);
					border-radius: var(--radius-card);
					box-shadow: var(--shadow-overlay);
				}

				select option + option {
					margin-block-start: var(--space-1);
				}

				select option {
					display: flex;
					align-items: center;
					justify-content: space-between;
					gap: var(--space-4);
					min-block-size: var(--hit-target-min);
					padding: var(--space-2) var(--space-3);
					border-radius: var(--radius-field);
					color: var(--color-on-surface);
					font-weight: var(--font-weight-medium);
				}

				select option:is(:hover, :focus-visible) {
					background-color: var(--color-surface-container-high);
					outline: none;
				}

				select option:checked {
					background-color: var(--color-primary-container);
					color: var(--color-on-primary-container);
					font-weight: var(--font-weight-semibold);
				}

				select option::checkmark {
					order: 1;
					content: '';
					flex: none;
					/* tokens:ignore -- the drawn check: its box, stroke and
					   tilt are one shape and move with nothing else. */
					inline-size: 0.375rem;
					block-size: 0.7rem;
					border: solid currentColor;
					border-width: 0 var(--border-active) var(--border-active) 0;
					rotate: 45deg;
				}

				select option:disabled {
					opacity: var(--opacity-disabled);
				}
			}
		}
	}
</style>
