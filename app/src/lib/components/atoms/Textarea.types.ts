import type { HTMLTextareaAttributes } from 'svelte/elements';
import type { InputWidth } from './TextInput.types.js';

export interface Properties {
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
}
