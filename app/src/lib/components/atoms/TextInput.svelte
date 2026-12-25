<!--
	The single-line text control, and the one decision that is not a prop.

	## It fills the space it is given

	An `<input>` with no width of its own paints at the browser's default
	`size` -- about 208px, whichever column it is put in. That is not a
	width anybody chose, and it is the reason a form holding all three
	controls did not agree with itself: `Select` and `Textarea` both
	stretch, so a full-width Select sat directly above a 208px box asking
	for a street address (#805).

	So this one stretches too, and that is govuk-frontend's own base
	rather than a departure from it. Its `_mixin.scss` sets `.govuk-input
	{ width: 100% }`, and every `govuk-input--width-N` class is a
	`max-width` that *narrows* that base. GOV.UK's Text input sizing rule
	-- a box that could hold a sentence invites one -- is the per-field
	step layered on top, never the default.

	## How a caller narrows one field: `width`, in characters

	`width` is GOV.UK's own scale -- `govuk-input--width-2/3/4/5/10/20/30`
	-- named by how many characters the field holds, never by a length:
	`width={20}` is a name, `width={10}` a six-digit code or a ZIP+4,
	`width={2}` a week of pregnancy. A caller picks the smallest step
	that holds the longest answer the field takes, and a field that holds
	a sentence or an address line passes nothing and keeps the column,
	up to a reading measure (#2158).

	It is a `max-inline-size`, never a width, so the 100% base above still
	holds below it: in a 320px column a `width={30}` box shrinks with the
	column instead of overflowing it (ADR-0024). The length is `ch` -- the
	advance of a zero, so it tracks the font rather than a canvas
	measurement -- with one character of slack past the count, because a
	4 is wider than a 0 and "1988" clipped at an exact 4ch (`DateFields`
	found that on the rendered page), plus this atom's own padding and
	border, which sit inside the box rather than beside it.

	This was a wrapper per caller until #1216. #805 left it there on
	purpose -- two callers each narrowing with one declaration on a
	wrapper they already rendered was below the bar for a prop -- and
	recorded the bar: "a third with the same shape". The design audit of
	#2001 found about eighteen screens with the same shape, so the widths
	are named here once, on this atom and on `Select` and `Textarea`
	beside it, and `LabeledField` passes a field's `width` through to
	whichever of the three it holds. The intake address route's two
	wrapper widths moved onto the prop with it.

	**A date sizes to its control, and takes no `width`.** A native
	`type="date"` or `type="datetime-local"` control lays its own
	segments out, so it is capped at its own content width: a column-wide
	box around one is mostly empty, and a character count would be a
	guess at the browser's segment layout.

	**`prefix` and `suffix` say the unit** -- "$" before a fee, "days"
	after a count -- where the unit is what makes the narrow box read
	right. They are `aria-hidden`, as GOV.UK's are, so the unit still has
	to be in the label or the hint: a screen reader reads the label, not
	the box beside the field.

	`LabeledField`'s `orientation="inline"` keeps its `auto` track, which
	is shrink-to-fit: the track sizes to the control rather than the
	other way round, so a percentage resolves against an intrinsic width
	the control itself contributes. That is the right answer for the
	checkbox and the toggle that row holds, and a `width` there is still a
	cap. That component's own comment records it.
-->
<script module lang="ts">
	export { INPUT_WIDTHS, type InputWidth } from './TextInput.types.js';
</script>

<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import Icon from './Icon.svelte';
	import type { Properties } from './TextInput.types.js';

	const generatedId = $props.id();

	let {
		id = generatedId,
		value,
		onInput,
		type = 'text',
		name,
		required = false,
		disabled = false,
		invalid = false,
		describedBy,
		minlength,
		maxlength,
		min,
		max,
		step,
		inputmode,
		enterkeyhint,
		autocomplete,
		ariaLabel,
		passwordLabel = 'password',
		passwordrules,
		width,
		prefix,
		suffix,
		pill = false,
		isGlassless = false,
		end,
		endTargets = 1
	}: Properties = $props();

	// Defaults to hidden (#470): a password field starts masked, and only
	// this toggle -- never the browser back button, a re-render, or a
	// prop change -- reveals it.
	let isRevealed = $state(false);
	let revealStatus = $state('');
	const isPassword = $derived(type === 'password');
	const effectiveType = $derived(isPassword && isRevealed ? 'text' : type);
	const isJoined = $derived(isPassword || Boolean(prefix) || Boolean(suffix));

	// GOV.UK's Password input (#1703): the button's name is the state, so it
	// carries no aria-pressed, and a live region says what the press did.
	function toggleReveal() {
		isRevealed = !isRevealed;
		revealStatus = `Your ${passwordLabel} is ${isRevealed ? 'visible' : 'hidden'}`;
	}

	// A sent or restored page never leaves the value readable on screen.
	function hidePassword() {
		isRevealed = false;
	}

	function hideOnSubmit(input: HTMLInputElement) {
		const { form } = input;
		if (!isPassword || !form) return;
		form.addEventListener('submit', hidePassword);
		return () => form.removeEventListener('submit', hidePassword);
	}
</script>

<svelte:window onpageshow={hidePassword} />

{#snippet field()}
	<input
		{id}
		type={effectiveType}
		{name}
		{value}
		{required}
		{disabled}
		{minlength}
		{maxlength}
		{min}
		{max}
		{step}
		{inputmode}
		{enterkeyhint}
		{autocomplete}
		{passwordrules}
		spellcheck={isPassword ? false : undefined}
		autocapitalize={isPassword ? 'none' : undefined}
		{@attach hideOnSubmit}
		aria-label={ariaLabel}
		class:invalid
		class:joined={isJoined}
		class:after-prefix={Boolean(prefix)}
		class:before-end={isPassword || Boolean(suffix)}
		class:sized={width !== undefined}
		class:pill
		style:--input-chars={width}
		aria-invalid={invalid}
		aria-describedby={describedBy}
		oninput={(event_) => onInput(event_.currentTarget.value)}
	/>
{/snippet}

{#if pill}
	<span class="pill-field" class:glassed={!isGlassless} style:--end-targets={end ? endTargets : 0}>
		{#if !isGlassless}
			<span class="glass" aria-hidden="true"><Icon name="magnifying-glass" size={20} /></span>
		{/if}
		{@render field()}
		{#if end}
			<span class="end">{@render end()}</span>
		{/if}
	</span>
{:else if isJoined}
	<span class="joined-field">
		{#if prefix}
			<span class="affix prefix" aria-hidden="true">{prefix}</span>
		{/if}
		{@render field()}
		{#if suffix}
			<span class="affix suffix" aria-hidden="true">{suffix}</span>
		{/if}
		{#if isPassword}
			<span class="visually-hidden" aria-live="polite">{revealStatus}</span>
			<button
				type="button"
				class="reveal-toggle"
				{disabled}
				onclick={toggleReveal}
			>
				<Icon name={isRevealed ? 'eye-slash' : 'eye'} size={20} />
				<span class="visually-hidden">{isRevealed ? `Hide ${passwordLabel}` : `Show ${passwordLabel}`}</span>
			</button>
		{/if}
	</span>
{:else}
	{@render field()}
{/if}

<style>
	@layer components {
		input {
			/* The width nobody chose, chosen -- see the comment at the top
			   of this file. `border-box` is global (reset.css), so the
			   padding below sits inside the 100% rather than pushing the
			   control past its column. Up to a reading measure (#2158),
			   as `Textarea` and `Select` are: a record page's section
			   column has no `--form-max`, and an unsized field there ran
			   to 1,044px at 1440 under text that stops at 650. A column
			   narrower than the measure is filled, as before. */
			inline-size: 100%;
			max-inline-size: var(--measure);
			min-height: var(--hit-target-min);
			padding: var(--space-2) var(--space-3);
			color: var(--color-on-surface);
			background-color: var(--color-surface-bright);
			border: var(--border-thin) solid var(--color-outline);
			border-radius: var(--radius-field);
		}

		input.invalid {
			border-color: var(--color-error);
			box-shadow: inset 0 0 0 var(--border-thin) var(--color-error);
		}

		input:disabled {
			cursor: not-allowed;
			opacity: var(--opacity-disabled);
		}

		input:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		/* GOV.UK's Text input width, in characters -- see the comment at
		   the top of this file for the slack and the padding. */
		input.sized {
			--input-chrome: 0ch;

			max-inline-size: calc(
				(var(--input-chars) + 1) * 1ch + var(--space-6) + 2 * var(--border-thin) +
					var(--input-chrome)
			);
		}

		/* The browser draws its spin buttons inside the same box, so a
		   number field's step holds its digits beside them. */
		input.sized[type='number'] {
			--input-chrome: var(--space-5);
		}

		/* The browser's own clear glyph is not drawn: a search is cleared by its
		   applied filter's ×, in this system's icon, or by Escape. */
		input[type='search']::-webkit-search-cancel-button {
			appearance: none;
		}

		/* A native date control lays out its own segments, so it is
		   capped at its own content width rather than at a guessed
		   character count. Still under the 100% base, so a 320px column
		   wins over it. */
		input:is([type='date'], [type='time'], [type='datetime-local']) {
			max-inline-size: max-content;
		}

		/* The browser pads its own field row by a pixel either side, which made a
		   date box two pixels taller than a text box or a select beside it. */
		input:is([type='date'], [type='time'], [type='datetime-local'])::-webkit-datetime-edit-fields-wrapper {
			padding: 0;
		}

		.pill-field {
			position: relative;
			display: block;
			inline-size: 100%;
			max-inline-size: var(--measure);
		}

		.glass {
			position: absolute;
			inset-block: 0;
			inset-inline-start: var(--space-4);
			display: flex;
			align-items: center;
			color: var(--color-on-surface-variant);
			pointer-events: none;
		}

		input.pill {
			padding-inline: var(--space-4) max(var(--space-4), calc(var(--end-targets) * var(--hit-target-min)));
			border-radius: var(--radius-pill);
		}

		.glassed > input.pill {
			padding-inline-start: calc(var(--space-4) + var(--space-5) + var(--space-2));
		}

		.end {
			position: absolute;
			inset-block: 0;
			inset-inline-end: 0;
			display: flex;
			align-items: center;
		}

		.joined-field {
			display: flex;
			align-items: stretch;
			inline-size: 100%;
		}

		/* `min-inline-size: 0` is this atom's own, not the kind a caller
		   was made to write: the field is a flex item beside the reveal
		   toggle or a unit, and a flex item's automatic minimum would
		   otherwise stop it shrinking far enough to leave those their
		   room. `0 1 auto` rather than `1`, so a sized field stops at its
		   width and the unit sits right after it, not at the column's
		   far edge. */
		input.joined {
			flex: 0 1 auto;
			min-inline-size: 0;
		}

		input.after-prefix {
			border-start-start-radius: 0;
			border-end-start-radius: 0;
		}

		input.before-end {
			border-start-end-radius: 0;
			border-end-end-radius: 0;
		}

		/* GOV.UK's prefix and suffix: a quiet box joined to the field,
		   in the field's own outline, so the unit reads as part of it. */
		.affix {
			display: inline-flex;
			flex: none;
			align-items: center;
			padding-inline: var(--space-3);
			color: var(--color-on-surface-variant);
			background-color: var(--color-surface-container);
			border: var(--border-thin) solid var(--color-outline);
		}

		.prefix {
			border-inline-end: none;
			border-start-start-radius: var(--radius-field);
			border-end-start-radius: var(--radius-field);
		}

		.suffix {
			border-inline-start: none;
			border-start-end-radius: var(--radius-field);
			border-end-end-radius: var(--radius-field);
		}

		.reveal-toggle {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			min-inline-size: var(--hit-target-min);
			padding: var(--space-2) var(--space-3);
			color: var(--color-on-surface);
			background-color: var(--color-surface-bright);
			border: var(--border-thin) solid var(--color-outline);
			border-inline-start: none;
			border-start-end-radius: var(--radius-field);
			border-end-end-radius: var(--radius-field);
		}

		.reveal-toggle:hover {
			background-color: var(--color-outline-variant);
		}

		.reveal-toggle:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.reveal-toggle:disabled {
			cursor: not-allowed;
			opacity: var(--opacity-disabled);
		}
	}
</style>
