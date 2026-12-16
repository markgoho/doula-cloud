<!--
	The long-text control, and the two decisions it carries.

	## Growth: bounded, and CSS-only

	`rows` is a starting height, never a cap. Growth is `field-sizing:
	content` -- one declaration, no ResizeObserver, no mirrored shadow node
	-- so a contract body stops being a five-line porthole onto a thousand
	words. It is Baseline newly available (Chrome 123, Safari 26.2, Firefox
	152); where it is unsupported the `rows` attribute still applies and the
	field is simply fixed, which is what it is today.

	Growth is bounded at both ends, which is what keeps it inside ADR-0020:
	`min-block-size` holds the starting height so an empty field cannot
	collapse, and `max-block-size` stops the field pushing the submit button
	off the screen -- past it the textarea scrolls, as a textarea always
	has. Movement is only ever a direct response to a keystroke, and never
	unbounded.

	## The character count: only against a real limit

	`maxLength` is optional and almost nothing passes it. GOV.UK's rule is
	kept verbatim -- a counter on a field with no limit reads as a target
	and makes people write to it -- and #468 established that a field has
	one only where the server enforces a maximum: the two Practice website
	facts, at `website.MaxFactLength`, refused by the handler and again by
	00045's CHECK constraint, and a void request's reason (#2959), at
	`contracts.MaxVoidRequestReasonRunes`.

	Where it does ship, the shape is govuk-frontend's, with the parts this
	app does not need left out. There are three nodes, not one:

	- a static description, visually hidden, naming the budget. It is what
	  `aria-describedby` points at, so the limit is announced on arrival
	  rather than only after typing.
	- a visually hidden `aria-live="polite"` region carrying the running
	  count, updated one second after the last keystroke. A live region on
	  the visible node would announce every character typed.
	- the visible count, `aria-hidden`, so the same number is not spoken
	  twice.

	No `maxlength` attribute: a hard cap silently truncates pasted text.
	Going over is a state the person can see and fix -- the count goes
	negative and turns red -- and the refusal belongs to the caller's
	submit and to the handler behind it.

	Characters are counted as code points, not UTF-16 code units, because
	`api/internal/website` counts them with `utf8.RuneCountInString`. An
	emoji costs one there, so it costs one here; `.length` would show a
	person a budget the server does not enforce.
-->
<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';
	import type { InputWidth } from './TextInput.svelte';

	/*
	 * govuk-frontend's own figure: long enough that a touch typist is not
	 * interrupted mid-word, short enough that the count is current by the
	 * time anyone reaches for it.
	 */
	const ANNOUNCE_AFTER_MS = 1000;

	const generatedId = $props.id();

	let {
		id = generatedId,
		value,
		onInput,
		name,
		required = false,
		disabled = false,
		invalid = false,
		describedBy,
		/*
		 * For the two field-template editors, whose option lists sit in a
		 * repeating row with no label of their own. Every other caller
		 * wraps this in `LabeledField` and leaves it unset.
		 */
		ariaLabel,
		rows = 4,
		maxLength,
		placeholder,
		maxLines,
		autocomplete,
		width
	}: {
		id?: string;
		value: string;
		onInput: (value: string) => void;
		name?: string;
		// A hint goes on `LabeledField` (#1751); `placeholder` below is the
		// reply row's one departure.
		required?: boolean;
		disabled?: boolean;
		invalid?: boolean;
		describedBy?: string;
		ariaLabel?: string;
		rows?: number;
		maxLength?: number;
		// The reply row of a thread, whose accessible name is its placeholder (#3031).
		placeholder?: string;
		// A ceiling below the 20 lines a contract body is given.
		maxLines?: number;
		// Whose data this is, per docs/design/govuk-alignment.md (#469).
		autocomplete?: HTMLTextareaAttributes['autocomplete'];
		/*
		 * How many characters a line holds, on the scale `TextInput`
		 * names and argues (#1216). Almost every long answer keeps the
		 * column; unset is that.
		 */
		width?: InputWidth;
	} = $props();

	const isCounted = $derived(maxLength !== undefined);
	const budgetId = $derived(`${id}-budget`);
	const remaining = $derived((maxLength ?? 0) - [...value].length);
	const isOverLimit = $derived(isCounted && remaining < 0);

	/*
	 * The budget, not the running count. The count is a live region, and a
	 * live region named by aria-describedby is read twice.
	 */
	const control = $derived(
		[describedBy, isCounted ? budgetId : undefined].filter(Boolean).join(' ') || undefined
	);

	function pluralize(count: number, noun: string): string {
		return `${count} ${noun}${count === 1 ? '' : 's'}`;
	}

	const countMessage = $derived(
		remaining < 0
			? `You have ${pluralize(-remaining, 'character')} too many`
			: `You have ${pluralize(remaining, 'character')} remaining`
	);

	let announcedMessage = $state('');

	let announcedStanding = '';

	$effect(() => {
		const pending = countMessage;
		const standing = remaining < 0 ? 'over' : (remaining === 0 ? 'at' : 'under');
		if (announcedStanding && standing !== announcedStanding) {
			announcedStanding = standing;
			announcedMessage = pending;
			return;
		}
		const timer = setTimeout(() => {
			announcedStanding = standing;
			announcedMessage = pending;
		}, ANNOUNCE_AFTER_MS);
		return () => clearTimeout(timer);
	});
</script>

<textarea
	{id}
	{name}
	{value}
	{rows}
	{required}
	{disabled}
	{autocomplete}
	aria-label={ariaLabel}
	class:invalid
	class:sized={width !== undefined}
	style:--textarea-rows={rows}
	style:--textarea-max-lines={maxLines}
	{placeholder}
	style:--input-chars={width}
	aria-invalid={invalid}
	aria-describedby={control}
	oninput={(event_) => onInput(event_.currentTarget.value)}
></textarea>

{#if maxLength !== undefined}
	<p id={budgetId} class="visually-hidden">
		You can enter up to {pluralize(maxLength, 'character')}
	</p>
	<p class="visually-hidden" aria-live="polite">{announcedMessage}</p>
	<p class="count" class:over={isOverLimit} aria-hidden="true">{countMessage}</p>
{/if}

<style>
	@layer components {
		textarea {
			/*
			 * The ceiling, in lines. Deliberately generous -- it is there to
			 * stop a thousand-word contract body from becoming the whole
			 * page, not to discourage a long answer -- and unitless, so it
			 * scales with whatever line height the type scale gives the
			 * control.
			 */
			--textarea-max-lines: 20;

			/*
			 * Fills the column it is given, up to a reading measure
			 * (#2158), the cap `Text` (#2020) and `SummaryList` (#2021)
			 * already keep. #1216 left a long answer the whole column on
			 * the assumption that the column was a form's, capped at
			 * `--form-max`; a record page's section column has no such
			 * cap, so at 1440 the void request's Reason ran to 1,044px
			 * under a summary list that stops at 650. GOV.UK sizes a
			 * textarea to the answer it expects, and no answer is wider
			 * than the text it is written under. Intrinsic: in a column
			 * narrower than the measure the cap never applies and the
			 * field fills it, so 320px is unchanged. A `width` narrows it
			 * further below.
			 */
			inline-size: 100%;
			max-inline-size: var(--measure);
			padding: var(--space-3);
			color: var(--color-on-surface);
			background-color: var(--color-surface-bright);
			border: var(--border-thin) solid var(--color-outline);
			border-radius: var(--radius-field);
			/*
			 * Where `field-sizing` is unsupported this is the whole story
			 * and `rows` sets the height; where it is supported these two
			 * become the floor and the ceiling of the growth.
			 */
			min-block-size: calc(var(--textarea-rows) * 1lh);
			max-block-size: calc(var(--textarea-max-lines) * 1lh);
		}

		/* `TextInput`'s formula, for the same reason. */
		textarea.sized {
			max-inline-size: calc(
				(var(--input-chars) + 1) * 1ch + var(--space-6) + 2 * var(--border-thin)
			);
		}

		@supports (field-sizing: content) {
			textarea {
				field-sizing: content;
			}
		}

		textarea.invalid {
			border-color: var(--color-error);
			box-shadow: inset 0 0 0 var(--border-thin) var(--color-error);
		}

		textarea:disabled {
			cursor: not-allowed;
			opacity: var(--opacity-disabled);
		}

		textarea:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.count {
			margin: 0;
			color: var(--color-on-surface-muted);
			font-size: var(--text-body-sm-size);
		}

		.count.over {
			color: var(--color-error);
			font-weight: var(--font-weight-medium);
		}
	}
</style>
