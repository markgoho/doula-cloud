import type { Snippet } from 'svelte';
import type { HTMLInputAttributes } from 'svelte/elements';

/*
 * GOV.UK's Text input widths, as the number of characters each holds
 * (#1216). Exported from here because the three input atoms and
 * `LabeledField` share one scale -- see the comment at the top of
 * this file.
 */
export type InputWidth = 2 | 3 | 4 | 5 | 10 | 20 | 30;

/** The scale in order, smallest first, for a caller that picks the
 * smallest step that holds a known length (#1999). */
export const INPUT_WIDTHS: readonly InputWidth[] = [2, 3, 4, 5, 10, 20, 30];

export interface Properties {
	id?: string;
	value: string;
	onInput: (value: string) => void;
	/*
	 * type="date" wraps the native control rather than composing a
	 * day/month/year set of its own (#404): the native control already
	 * owns locale-correct formatting, a calendar picker and keyboard
	 * support, and Chromium exposes it with the same accessible role
	 * ("textbox") as the rest of this atom, so LabeledField's id/
	 * describedBy/invalid wiring needs no special case for it. Its three
	 * segments (day, month, year) each get their own accessible name
	 * from the browser in the page's locale -- this atom's `label`
	 * names the field as a whole, not each segment. Arrow keys move
	 * within a segment, Tab moves between them, and a screen reader
	 * announces each segment's name and value as it is focused.
	 *
	 * type="datetime-local" is the same case, plus a time: a Visit's
	 * scheduled instant (#250) is chosen, not memorized, and carries a
	 * time of day GOV.UK's three-box Dates pattern has no room for.
	 * type="time" is that time on its own, beside a day that may come
	 * already chosen: a day pressed on the Schedule's month (#3631).
	 */
	type?: 'text' | 'email' | 'password' | 'tel' | 'url' | 'search' | 'number' | 'date' | 'time' | 'datetime-local';
	name?: string;
	/*
	 * No `placeholder` (#1751). GOV.UK's Text input guidance, adopted by
	 * ADR-0021: placeholder text is not a label, a hint or an example,
	 * and it goes away the moment a person types. A hint belongs on
	 * `LabeledField`, where it stays on screen and is announced.
	 */
	required?: boolean;
	disabled?: boolean;
	invalid?: boolean;
	describedBy?: string;
	minlength?: number;
	/*
	 * The hard cap #468 found missing: a one-character initial and a
	 * six-digit access code both silently truncate pasted text without
	 * it, which is the behavior the two callers want rather than a
	 * side effect (#492).
	 */
	maxlength?: number;
	/*
	 * The floor a type="number" field will accept -- a quantity of
	 * credits starts at 1, not at 0 or -3. Separate from `minlength`,
	 * which counts characters rather than reading the value.
	 */
	min?: number | string;
	/*
	 * The ceiling `min` is the floor of: a number for type="number", a
	 * `YYYY-MM-DD` day for type="date".
	 */
	max?: number | string;
	/*
	 * type="number"'s increment, so a money field can accept cents
	 * (`step={0.01}`) instead of whole units only. No dedicated money
	 * control exists yet -- a prefix and rune-safe cents parsing stayed
	 * fog until a third money field justified one (#492). #1009's Refund
	 * amount was that third; #1411 builds the control.
	 */
	step?: number;
	/*
	 * Whose data this is, per docs/design/govuk-alignment.md: a WHATWG
	 * token on a field about the person filling the form in, "off" on a
	 * field about someone else (#469). Left undefined rather than
	 * defaulted, so a caller that forgets it gets the browser's own
	 * default rather than a false "off".
	 */
	autocomplete?: HTMLInputAttributes['autocomplete'];
	/*
	 * The on-screen keyboard a phone offers. Separate from `type`
	 * because the two do different jobs: `type` decides what the browser
	 * will refuse to submit, and a field that deliberately accepts what
	 * type="url" refuses -- "facebook.com/your-practice", which the
	 * server normalizes rather than rejects (#440) -- still wants the URL
	 * keyboard.
	 */
	inputmode?: 'text' | 'url' | 'email' | 'tel' | 'numeric' | 'decimal' | 'search';
	/*
	 * The label of the phone keyboard's Enter key: "search" for a field a
	 * Search button sends (#3751).
	 */
	enterkeyhint?: 'enter' | 'done' | 'go' | 'next' | 'previous' | 'search' | 'send';
	/*
	 * The only accessible name when a row has no wrapping <label> or
	 * LabeledField -- a table-style editor where the visible text
	 * belongs to the row, not the field (#492). LabeledField remains
	 * the default; this is the recorded exception to it.
	 */
	ariaLabel?: string;
	/*
	 * Names which password the reveal toggle affects, for its own
	 * accessible name ("Show password" / "Hide password") -- not the
	 * field's own <label>, which LabeledField already owns. Every
	 * password field in the app today is the only one on its screen,
	 * so the generic default reads correctly everywhere; a page that
	 * ever shows two at once (a new-password field beside a
	 * current-password one) passes something that tells them apart
	 * (#470).
	 */
	passwordLabel?: string;
	/*
	 * The rule Safari reads when it generates a password (#1813). A
	 * screen that sets a password passes `PASSWORD_RULES` from
	 * passwordRule.ts; a screen that only reads one passes nothing.
	 */
	passwordrules?: string;
	/*
	 * How many characters the field holds, on GOV.UK's scale -- see
	 * the comment at the top of this file. Unset is the whole column.
	 */
	width?: InputWidth;
	/*
	 * The unit, before or after the box ("$", "days"). Hidden from
	 * assistive technology, so the label or hint has to say it too.
	 */
	prefix?: string;
	suffix?: string;
	/*
	 * A list's search field, as `SearchField` draws it: a pill with a
	 * magnifying glass at its start.
	 */
	pill?: boolean;
	/*
	 * A pill with no glass at its start, where the glass is the button
	 * at its end.
	 */
	isGlassless?: boolean;
	/*
	 * Controls inside the pill's end. `endTargets` is how many 44px
	 * targets the field keeps room for, drawn or not, so a control that
	 * appears moves nothing.
	 */
	end?: Snippet;
	endTargets?: number;
}
