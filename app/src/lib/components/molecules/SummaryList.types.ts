import type { Snippet } from 'svelte';

export interface SummaryListRow {
	label: string;
	value: string;
	/**
	 * What the row's action changes, in words -- "given name", "care
	 * phase". Its presence is what says the reader may change this
	 * row: a row without it draws no action cell. Every row's action
	 * reads the same word, "Change", so without this a screen reader
	 * user listing the page's controls hears "Change" once per row;
	 * GOV.UK's own answer is visually-hidden text after it, which is
	 * what this becomes.
	 */
	changes?: string;
	/**
	 * Whether the row's `detail` is drawn under it -- the in-place form
	 * a Change opens on a record page (#1998). The caller owns which
	 * row is open, because the caller owns what the form does.
	 */
	isDetailShown?: boolean;
	/**
	 * A word or two marking the row, drawn as a neutral `Badge` on a
	 * line under the label -- "No longer collected" on a Client's answer
	 * to a question the Practice stopped asking (#2008).
	 */
	tag?: string;
	/**
	 * Why a row has no action, said at the row's end on the same line
	 * as its tag -- "Kept, not collected" (#2008). Drawn only on a row
	 * that draws no action, so a row never carries both.
	 */
	status?: string;
}

export interface Properties<Row extends SummaryListRow = SummaryListRow> {
	rows: Row[];
	/**
	 * Draws a row's value in place of its `value` text: a link, a
	 * `<time>`, a control -- whatever the caller's value is. A row's
	 * `value` text still names it to the caller (`DataTable` keeps its
	 * accessor's string there).
	 */
	value?: Snippet<[Row, number]>;
	action?: Snippet<[Row, string]>;
	/**
	 * Drawn under a row whose `isDetailShown` is set, across the
	 * row's whole width.
	 */
	detail?: Snippet<[Row]>;
	/**
	 * A bordered card around the list, as the Engagement's drawing has
	 * it. `CheckAnswers` leaves it off: its sections are already set
	 * apart by their own headings.
	 */
	isBordered?: boolean;
	/**
	 * Every row's key above its value at any width, as a Birth Plan's
	 * questions are: a question is a sentence, and a sentence in a key
	 * column wraps to a ribbon. Without it a row stacks only where the
	 * key and the value cannot share a line.
	 */
	isStacked?: boolean;
	/**
	 * Every key beside its value at any width, the keys in one column so
	 * the values start at one edge, and the rows close with no rule
	 * between them: a few totals read in one glance before the list
	 * they sum, the Invoices list's (#2746). A value too long for its
	 * track wraps inside it. For rows with no action, tag or detail.
	 */
	isCompact?: boolean;
	/**
	 * Every key beside its value where the list has the width for it, the
	 * keys in one column so the values start at one edge, and the action
	 * still right after its value. Narrower, a key stands over its value.
	 */
	isWide?: boolean;
	/**
	 * The id of a line that says whose figures these are, such as the
	 * Invoices list's "Totals for Invoices sent in October 2026."
	 */
	describedBy?: string;
}
