import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
import type { Snippet } from 'svelte';
import type { PageReadState } from '#lib/pageRead.svelte.js';

export interface Properties {
	title: string;
	/**
	 * The Staff side leaves this unset and gets the product name; the
	 * Client portal passes its Practice's name (#431, #487).
	 */
	serviceName?: string;
	/**
	 * What the save that led here did, such as "Work with Pat
	 * started." (#1611, #1710): `takeOutcome`'s message. Rendered as a
	 * status `Notice` before the <h1>, which is GOV.UK's position for a
	 * notification banner, and focused on arrival, as GOV.UK asks of a
	 * success banner on the page a form leads to. A string and not a
	 * Snippet: every page a save leads to says it the same way.
	 */
	outcome?: string;
	/**
	 * GOV.UK's Back link, above everything else on the record, the
	 * outcome banner included (#1998): the Engagement's drawing has
	 * "← Clients" there. Page arrangement is the Template's, so the
	 * place is here and the words are the route's.
	 */
	backHref?: string;
	backLabel?: string;
	/**
	 * The route's own move for the Back link, when a plain navigation
	 * would drop something the page it returns to keeps in history state.
	 * It owns `preventDefault()`; with no script the href still works.
	 */
	onBack?: (event: MouseEvent) => void;
	/**
	 * The record will have a Back link whose target is its own data,
	 * such as the Practice Your account came from (#2251). While `read` is
	 * loading, its line is held so the title does not move when it
	 * lands.
	 */
	isBackPending?: boolean;
	/**
	 * A line directly under the name, kept in one block with it so it
	 * stays under the name when the actions wrap below (#3210).
	 */
	underTitle?: Snippet;
	/**
	 * The words `underTitle` usually holds, kept as a line while `read`
	 * is loading so nothing below moves when it lands.
	 */
	pendingUnderTitle?: string;
	/**
	An act that sits beside the under-title once loaded, drawn as a hidden word so the line wraps as it will.
	*/
	pendingUnderTitleAct?: string;
	summary?: Snippet;
	/**
	 * The shape of a `SummaryList` summary, known before its data
	 * (#2251): one entry per row, with its
	 * label, a value as long as a usual one (with a note under it as
	 * a second line, such as "Last confirmed"), and the words of its
	 * row action if it has one.
	 * While `read` is loading, a bordered card of these rows holds the
	 * summary's space, each value drawn as bars that wrap where its
	 * words would. A summary of another shape, or none, passes nothing
	 * and gets no placeholder.
	 */
	summaryRows?: readonly { label: string; value: string | readonly string[]; action?: string }[];
	/**
	 * The words of the links a summary has under its card, such as the
	 * Engagement's "View Client" (#2258), held as a line while loading.
	 */
	summaryLinks?: readonly string[];
	/**
	 * One line under the title, before the sections: the header's own
	 * facts (#2755). It holds no control.
	 */
	statusLine?: Snippet;
	/**
	 * The status line's cells as bars, while `read` is loading, so nothing
	 * below it moves when the line lands: each cell's label and the words a
	 * usual value holds, in the strip's order.
	 */
	pendingFacts?: readonly PendingFact[];
	/**
	 * The lines each pending cell holds, for a status line whose landed
	 * cells hold as many (`RecordFacts`' `minLines`).
	 */
	pendingFactLines?: number;
	/**
	 * The tab's title while `title` is not yet known, so it never reads
	 * as a bare " — DoulaCloud".
	 */
	tabTitle?: string;
	actions?: Snippet;
	/**
	 * The actions to draw beside the title while `read` is loading, for a
	 * route whose actions do not wait on its record (#2251), so the
	 * title row does not grow when they land. Usually `actions` itself.
	 */
	loadingActions?: Snippet;
	sections: Section[];
	/**
	 * The record's own read (#480, `pageRead.svelte.ts`): loading, with
	 * the Skeleton's accessible label; failed, with the Notice's
	 * message; or loaded, which is also what leaving it out means.
	 */
	read?: PageReadState;
	/**
	 * Reads the record again. A failed `read` draws a "Try again"
	 * button under its Notice; left out, the frame has none (#2754).
	 */
	onRetry?: () => void;
	/**
	 * The sections as a named list beside the picked section's pane, from a
	 * 50rem container, and as the list alone, with a Back link on the
	 * section, below it.
	 */
	sectionList?: SectionList;
	recordPage?: RecordPage;
	/**
	 * Stands before the name: the person's Avatar, on a record that is a
	 * person. While `read` is loading, a circle of its size holds its place.
	 */
	lead?: Snippet;
	/**
	 * The sections' own shape while `read` is loading, drawn under the
	 * header in place of a heading and bars per section, for a record whose
	 * sections are cards and columns.
	 */
	pendingSections?: Snippet;
	/**
	 * The summary's shape while `read` is loading, for a summary that is not
	 * a `SummaryList`, so nothing under the title moves when it lands.
	 */
	pendingSummary?: Snippet;
}

/**
 * A line's state: the words, with `tone` when the line needs someone to act
 * (`warning`) or is late or unread (`error`), or `pending` while the read is
 * in flight. Only a toned state is drawn, as a mark with no words; the words
 * (or `label`, when it says more) name the line for a screen reader.
 */
export type SectionState = { words: string; label?: string; tone?: 'warning' | 'error' } | { pending: true };
export type FlaggedState = { words: string; label?: string; tone: 'warning' | 'error' };

export interface PendingFact {
	label: string;
	words: string;
	/**
	 * The words of the act the landed cell draws after its value, so the row
	 * holds the act's 44px target as the landed one does.
	 */
	act?: string;
	/**
	 * Words standing ahead of `words` in a cell with a track, as the weeks and
	 * the on-call day do; every one after the first is hidden below 34rem.
	 */
	before?: readonly string[];
	isWide?: boolean;
	isGrowing?: boolean;
	hasTrack?: boolean;
}

export interface Section {
	heading: string;
	content: Snippet;
	/**
	With `sectionList`: the line's icon, drawn at 20px.
	*/
	icon?: IconName;
	/**
	With `sectionList`: the line's state.
	*/
	state?: SectionState;
	/**
	With `sectionList`: how far the pane's blocks reach. `measure` (the
	default) is the reading measure; `entries` is a log of ruled entries
	and also holds each entry's left column.
	*/
	width?: 'measure' | 'entries';
	/**
	With `sectionList`: a pane whose cards stand at the same edge as its
	other blocks, instead of filling the pane in as many columns as fit.
	*/
	capsCards?: boolean;
	/**
	With `recordPage`: the section stands on the first tab, in the order given.
	*/
	isHome?: boolean;
	/**
	With `isHome`: above the rows that open the other tabs (`first`), or beside them where there is room (`beside`). Left out, it stands under both.
	*/
	place?: 'first' | 'beside';
	/**
	With `recordPage`: the id of the tab the section stands in. A section with neither this nor `isHome` is a page of its own under the first tab.
	*/
	tab?: string;
	/**
	A fact or a link on the heading's line, such as the time a gap in cover runs. With `recordPage` it stands at the line's end; on an open record, right after the heading.
	*/
	aside?: Snippet;
}

export interface RecordTab {
	/**
	The id of the section that leads the tab, which its address names.
	*/
	id: string;
	label: string;
	/**
	A short fact on the tab's row of the first tab, or nothing where there is none yet.
	*/
	value?: string;
	/**
	`attention` is orange and `overdue` is red, in semibold.
	*/
	tone?: 'attention' | 'overdue';
}

/**
 * A record as one page whose parts are tabs (ADR-0089): the first tab holds
 * the sections that are `isHome` beside a row for each other tab. Narrow, the
 * rows are the way in, and each part is its own screen with a way back.
 * Opt-in.
 */
export interface RecordPage {
	/**
	The section id the address names, or undefined on a bare address.
	*/
	picked?: string;
	/**
	The first tab's name.
	*/
	firstTab: string;
	/**
	Every tab after the first, in order.
	*/
	tabs: readonly RecordTab[];
	/**
	The record's name, on the narrow control that leaves a part.
	*/
	backLabel: string;
	/**
	The headings beside the rows, held while the record loads.
	*/
	pendingHome: readonly string[];
	/**
	 * Called with a section the browser's find-in-page revealed, and with
	 * `undefined` for the first tab. Left out, the address hash is set.
	 */
	onPick?: (id: string | undefined) => void;
}

/**
 * The record's sections as a named list beside a pane (#3022). Opt-in: a
 * record without it is laid out as it always was.
 */
export interface SectionList {
	/**
	The section id the address names, or undefined on a bare address.
	*/
	picked?: string;
	/**
	The section opened on a bare address where the list sits beside the pane.
	*/
	first: string;
	/**
	The narrow back control's words: the record's name.
	*/
	backLabel: string;
	/**
	How many lines the loading frame holds, so the list's height is settled before the read lands.
	*/
	pendingLines?: number;
	/**
	 * Called with a section the browser's find-in-page revealed, and with
	 * `undefined` for the narrow back control. Left out, the address hash
	 * is set.
	 */
	onPick?: (id: string | undefined) => void;
}
