import type { HTMLInputAttributes } from 'svelte/elements';

export interface Properties {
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
