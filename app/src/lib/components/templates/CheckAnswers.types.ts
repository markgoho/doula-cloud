export interface Answer {
	label: string;
	value: string;
	changeHref: string;
	/**
	 * What the Change link changes, in words -- "given name", "email
	 * address". Every row's visible text is the same word, so without
	 * this a screen reader user listing the page's links hears "Change"
	 * nineteen times; GOV.UK's own answer is visually-hidden text after
	 * it, which is what this becomes.
	 */
	changes: string;
	/**
	 * An answer made of several, as a Practice's own questions are
	 * (#2621): one row and one Change however many it holds, each
	 * group drawn under its own heading when there is more than one.
	 * `value` still names the row to the caller.
	 */
	groups?: AnswerGroup[];
}

export interface AnswerGroup {
	heading: string;
	lines: string[];
}

export interface AnswerSection {
	/**
	 * Unset for a group that needs no heading (#2033): GOV.UK's Check
	 * answers heads only answers that form a group, so the built-in
	 * questions, one row each, sit under the page's own title.
	 */
	heading?: string;
	answers: Answer[];
}
