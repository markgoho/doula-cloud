import type { Snippet } from 'svelte';
import type { InputWidth } from '#lib/components/atoms/TextInput.types.js';

export interface ControlProperties {
	id: string;
	describedBy: string | undefined;
	invalid: boolean;
	/*
	 * This field's `width`, handed on for the control to take
	 * (`<TextInput {width} />`). Stated on the field, beside its label
	 * and hint, because what the answer holds is a fact about the
	 * question; the control is what sizes to it (#1216).
	 */
	width: InputWidth | undefined;
}

interface Shared {
	id?: string;
	label: string;
	error?: string;
	/*
	 * How many characters the answer holds, on the scale `TextInput`
	 * names and argues. This component draws nothing with it: it is
	 * passed through to the control (#1216).
	 */
	width?: InputWidth;
	/**
	 * The label stays for assistive technology and is not drawn, where a
	 * heading already names the one field (#3617).
	 */
	isLabelHidden?: boolean;
	children: Snippet<[ControlProperties]>;
}

/*
 * An inline field draws no hint, so it takes none: one passed here once left
 * aria-describedby naming an element that was not on the page.
 */
export type Properties = Shared &
	(
		| {
				orientation?: 'stacked';
				/*
				 * What the field is for, in the reader's words -- GOV.UK's hint
				 * text. It sits between the label and the control and is joined to
				 * the control by aria-describedby, so a screen reader announces the
				 * question and then the help rather than leaving the help
				 * unreachable beside it.
				 */
				hint?: string;
		  }
		| { orientation: 'inline'; hint?: undefined }
	);
