import type { Snippet } from 'svelte';
import type { JourneyStep } from '#lib/components/organisms/StepRail.svelte';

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

export interface Properties {
	journey: string;
	steps: JourneyStep[];
	/**
	 * The screen the page was opened from, which its Cancel goes to.
	 * Absent on a page whose own words are its way out.
	 */
	cancelHref?: string;
	title: string;
	/**
	 * The Staff side leaves this unset and gets the product name; the
	 * Client portal passes its Practice's name (#431, #487).
	 */
	serviceName?: string;
	caption?: string;
	/**
	 * Positioned here, built by the route (#467). Same rule as
	 * `QuestionPage`.
	 */
	errorSummary?: Snippet;
	sections: AnswerSection[];
	/**
	 * GOV.UK's declaration: what pressing the button agrees to, read
	 * after the answers and directly before the actions (#2049). The
	 * route writes the words and joins them to its button as the
	 * button's description; this Template only places them.
	 */
	declaration?: Snippet;
	actions: Snippet;
	/**
	 * Sets the page in a calm panel on the ground, for the screens a
	 * person meets before there is a Practice around them (ADR-0077).
	 */
	isPaneled?: boolean;
}
