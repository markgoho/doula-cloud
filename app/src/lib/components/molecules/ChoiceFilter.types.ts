import type { LabeledValue } from '#lib/roles.js';

export interface Properties {
	/**
	 * The dropdown's field name, for a form that is sent with no script.
	 */
	name: string;
	/**
	 * What the dropdown chooses, for a screen reader: "Doula".
	 */
	label: string;
	choices: readonly LabeledValue[];
	/**
	 * The values that are on. None is everything.
	 */
	chosen: readonly string[];
	/**
	 * The dropdown's first line, which narrows nothing: "Any Doula".
	 */
	everyLabel: string;
	/**
	 * What the dropdown says for an address that names several: "2 Doulas".
	 */
	severalLabel: (count: number) => string;
	/**
	 * Whether the choices are still being read: one disabled dropdown holds
	 * the place.
	 */
	isAwaited?: boolean;
	/**
	 * The list's address with these on.
	 */
	hrefOf: (chosen: string[]) => string;
	onChoose: (chosen: string[]) => void;
}
