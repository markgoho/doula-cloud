<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Properties {
		id?: string;
		name?: string;
		/*
		 * What a form submits for this box when it is checked: the browser's
		 * "on" when unstated. A GET form whose address is read by a route
		 * (the Clients list's filters) states the word that address carries.
		 */
		value?: string;
		checked: boolean;
		// eslint-disable-next-line unicorn-js/consistent-boolean-name -- mirrors the native HTMLInputElement `checked` property this atom wraps 1:1
		onChange: (checked: boolean) => void;
		disabled?: boolean;
		required?: boolean;
		invalid?: boolean;
		describedBy?: string;
		/* Names the box by one element's words when its label also holds
		   more than the name, as a boxed answer's description. */
		namedBy?: string;
		variant?: 'checkbox' | 'toggle';
		/*
		 * Whose data this is, per docs/design/govuk-alignment.md (#469).
		 * A checkbox is autofilled the same as any other control, and
		 * intake collecting a Practice's own questions ABOUT a Client
		 * (#466) is the first caller that has to say "off".
		 */
		autocomplete?: HTMLInputAttributes['autocomplete'];
	}

	const generatedId = $props.id();

	let {
		id = generatedId,
		name,
		value,
		checked,
		onChange,
		disabled = false,
		required = false,
		invalid = false,
		describedBy,
		namedBy,
		variant = 'checkbox',
		autocomplete
	}: Properties = $props();

	const naming = $derived(namedBy ? { 'aria-labelledby': namedBy } : {}); // spelling:ignore: aria-labelledby is an ARIA attribute name
</script>

<input
	{id}
	type="checkbox"
	{name}
	{value}
	{checked}
	{disabled}
	{required}
	{autocomplete}
	class:invalid
	class:toggle={variant === 'toggle'}
	role={variant === 'toggle' ? 'switch' : undefined}
	aria-invalid={invalid}
	aria-describedby={describedBy}
	{...naming}
	onchange={(event_) => onChange(event_.currentTarget.checked)}
/>

<style>
	@layer components {
		/*
		 * GOV.UK's box, drawn on the real <input> (#2014), the same way
		 * RadioGroup draws its circle (#1518): `--choice-size` square, a
		 * `--border-active` edge, and a tick when chosen. The browser's
		 * own box, tinted by accent-color, was 24px beside a 40px radio
		 * on the same form, and its edge is whatever the engine draws.
		 * The tick is the box's ::before, a polygon whose ink fills its
		 * own box, centered in the input, every length a share of the
		 * box so it keeps its shape and its place at any size.
		 */
		input:not(.toggle) {
			appearance: none;
			position: relative;
			flex-shrink: 0;
			inline-size: var(--choice-size);
			block-size: var(--choice-size);
			/* Never smaller than the text beside it, for the reason
			   RadioGroup gives: a box with `appearance: none` and no token
			   to size it would be a box of nothing. tokens:ignore -- `1em`
			   is the text's own size, a floor and not a design value. */
			min-inline-size: 1em;
			min-block-size: 1em;
			margin: 0;
			border: var(--border-active) solid var(--color-outline);
			border-radius: calc(var(--choice-size) / 5);
			background-color: var(--color-surface-bright);
			cursor: pointer;
		}

		input:not(.toggle):checked {
			border-color: var(--color-primary);
			background-color: var(--color-primary);
		}

		input:not(.toggle):checked::before {
			content: '';
			position: absolute;
			inset-block-start: 24.2%;
			inset-inline-start: 20%;
			inline-size: 60%;
			block-size: 51.6%;
			background-color: var(--color-on-primary);
			clip-path: polygon(0 23.3%, 40% 69.8%, 100% 0, 100% 30.2%, 40% 100%, 0 53.5%);
		}

		/* A refused box takes the error color on its edge, the way a
		   refused radio's ring does, beside the message above it. A
		   ticked one keeps its own color: it is usually the answer. */
		input.invalid:not(:checked) {
			border-color: var(--color-error);
		}

		/* Windows High Contrast drops the painted background and the
		   tick with it, so the system's own box is handed back. */
		@media (forced-colors: active) {
			input:not(.toggle) {
				appearance: auto;
			}

			input:not(.toggle):checked::before {
				content: none;
			}
		}

		input:disabled {
			cursor: not-allowed;
			opacity: var(--opacity-disabled);
		}

		input:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		input.toggle {
			appearance: none;
			position: relative;
			/* tokens:ignore -- the toggle's drawn track: its width, height,
			   knob and travel are one shape and move with nothing else. */
			inline-size: 2.5rem;
			block-size: 1.5rem;
			border: var(--border-thin) solid var(--color-outline);
			border-radius: var(--radius-pill);
			background-color: var(--color-outline-variant);
		}

		input.toggle::before {
			content: '';
			position: absolute;
			inset-block-start: var(--border-thin);
			inset-inline-start: var(--border-thin);
			/* tokens:ignore -- the toggle's drawn knob, sized to its track. */
			inline-size: 1.2rem;
			block-size: 1.2rem;
			border-radius: 50%;
			background-color: var(--color-surface-bright);
		}

		input.toggle:checked {
			background-color: var(--color-primary);
		}

		input.toggle:checked::before {
			/* tokens:ignore -- the knob's travel along its drawn track. */
			translate: 1rem 0;
		}

		@media (prefers-reduced-motion: no-preference) {
			input.toggle {
				transition: background-color var(--motion-state) var(--ease-out);
			}

			input.toggle::before {
				transition: translate var(--motion-state) var(--ease-out);
			}
		}
	}
</style>
