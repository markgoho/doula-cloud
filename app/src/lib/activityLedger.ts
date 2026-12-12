/**
 * #486's activity ledger, the shape every surface it appears on shares:
 * the practice-wide feed on the hub, the record-scoped ledger on the
 * staff Engagement page, and the same record-scoped read behind the
 * Client portal's own closed disclosure. One DTO
 * (activityfeed.Entry, api/internal/activityfeed/activityfeed.go --
 * engagement.ActivityEntry is the same shape plus the optional `detail`
 * sentence #887 added, which the other two readers never send), one
 * set of columns (dates.ts's formatActivityTimestamp for the meta
 * column, describeActivityAction for the body column, actorName already
 * resolved server-side for the muted column) -- three routes never build
 * their own.
 */

import type { IconName } from './components/atoms/Icon/manifest.js';
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import { clientActivityPhrase } from './clientRegister.js';
import { formatActivityTimestamp, formatCalendarDay, hasClockTime, formatInstantWithClock, formatInstantWithSeconds } from './dates.js';
import type { CursorPage } from './paginatedList.svelte.js';
import { clientsExportedDetail } from './clientExport.js';
import { contractsExportedDetail } from './contractExport.js';
import { invoicesExportedDetail } from './invoiceExport.js';
import { birthOutcomeLabel, endingReasons, engagementStatusText, type EngagementReference } from './engagementDetail.js';
import { kindLabel } from './engagementRequest.js';
import { onCallRuleChangeWords, ownRecordPhrase, staffActivityPhrase } from './staffActivityPhrases.js';

/**
 * subjectKind/subjectId are optional because loadEngagementActivityPage
 * reads the pre-existing engagement.ActivityEntry (Go), which #486
 * deliberately left untouched (see that loader's own doc comment) and
 * which carries neither -- it already knows which Engagement it is,
 * since the path itself names it. The two new readers
 * (activityfeed.Entry) always carry both; no route here renders either
 * field, so the difference is never user-visible.
 */
export interface ActivityEntry {
	subjectKind?: string;
	subjectId?: string;
	/**
	 * The person this entry is about, already resolved server-side: the
	 * staff member on a Membership row ("Renata Alvarez", or the server's
	 * word for someone who has left, #1148), and the Client on an
	 * Engagement's or a Client record's row on the Practice-wide feed
	 * (#2006). Optional because a Practice's own rows carry none, and the
	 * Engagement page's ledger sends none -- the page already names its
	 * Client. `staffActivityPhrase` puts it in the sentence.
	 */
	subjectName?: string;
	action: string;
	actorKind: string;
	actorName: string;
	actorStaffId?: string;
	/**
	 * One sentence the server already wrote about what this entry's diff
	 * says, in people's names -- a reassignment reads "Visit reassigned
	 * from <one Doula> to <another>" (#887). Optional because only an
	 * action with something to add beyond its own name carries it, and
	 * because engagement.ActivityEntry is the one reader that sends it:
	 * activityfeed.Entry has no diff to describe. An entry without one
	 * renders through describeActivityAction exactly as it does today.
	 */
	detail?: string;
	/**
	 * Both sides of what the entry changed, as the write side recorded
	 * them (`xBefore`/`xAfter`, raw enum values). Only
	 * engagement.ActivityEntry sends it -- activityfeed.Entry selects no
	 * diff, which is what keeps it off the Client portal -- and only the
	 * Engagement's own facts are read from it here (`factChangeText`).
	 */
	diff?: Record<string, unknown>;
	/**
	 * Which Visit a `visit_reassigned` row on the Practice-wide feed
	 * moved (#2666): the Visit's date when it moved, absent for one with
	 * no date, and the instant it was added.
	 */
	visitScheduledAt?: string;
	visitAddedAt?: string;
	/**
	 * The Doula a `visit_reassigned` row on the Practice-wide feed moved
	 * the Visit from and to (#2672), already resolved server-side.
	 */
	reassignedFromName?: string;
	reassignedToName?: string;
	createdAt: string;
}

/**
 * A raw action string ("invoice_raised") turned into a sentence-cased
 * phrase ("Invoice raised"). No ledger prints it any more: #2006 found
 * that the staff ledger reading it showed system words and named nobody,
 * and gave every action its own words in `staffActivityPhrases.ts`, the
 * way #708 had for the Client register. It stays as the Membership
 * history's fallback (`membershipHistory.ts`) and as the measure the two
 * phrase specs hold their tables against.
 */
export function describeActivityAction(action: string): string {
	const spaced = action.replaceAll('_', ' ');
	return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

type Diff = Record<string, unknown>;

/**
 * The word a side of a change reads as when nothing was recorded there.
 */
const NOT_RECORDED = 'Not recorded';

/** One side of a change: the label, `absent` for a recorded null, and
 * `undefined` when the diff does not carry that side at all. */
function side(value: unknown, label: (value: string) => string, absent = NOT_RECORDED): string | undefined {
	if (value === null) return absent;
	return typeof value === 'string' ? label(value) : undefined;
}

/** Both sides of one fact as "before to after", or `undefined` unless the
 * diff carries both. `labelBefore` differs from `label` only for a birth
 * outcome, whose date belongs to its own side; `absent` only for a due
 * date, whose gap the Engagement page calls "Not given" (#2118). */
function fromTo(
	diff: Diff,
	field: string,
	label: (value: string) => string,
	labelBefore: (value: string) => string = label,
	absent = NOT_RECORDED
): string | undefined {
	const before = side(diff[`${field}Before`], labelBefore, absent);
	const after = side(diff[`${field}After`], label, absent);
	return before === undefined || after === undefined ? undefined : `${before} to ${after}`;
}

/** Looks a stored value up in a label table, or shows it as stored if
 * this build has not labeled it -- `kindLabel`'s own leniency. */
function labelFrom(options: readonly { value: string; label: string }[]): (value: string) => string {
	return (value) => options.find((option) => option.value === value)?.label ?? value;
}

/** A birth outcome and the date the pregnancy ended read as one fact, the
 * way the Engagement page's own section shows them. */
function outcomeLabel(endedOn: unknown): (outcome: string) => string {
	return (outcome) => {
		const label = birthOutcomeLabel(outcome);
		return typeof endedOn === 'string' ? `${label}, ${formatCalendarDay(endedOn)}` : label;
	};
}

/**
 * How each of an Engagement's mutable facts reads as a change (#1423):
 * status, kind and birth outcome, the facts ADR-0015 made the Practice
 * answer "how did this come to be?" for. Each returns `undefined` when
 * the diff does not carry both sides, and the entry falls back to its
 * action alone.
 *
 * This is a table keyed by action, which `describeActivityAction` argues
 * against, and the argument does not carry here: that one is about naming
 * actions, which the write side already does once. These read the values
 * inside a diff, which the write side stores as raw enum values, and a
 * raw enum value never reaches the screen (#262) -- the labels for them
 * live in this app, so the sentence is built here rather than in Go. The
 * ending note stays out of every sentence on purpose: it is free text,
 * and the Engagement page is where it is read.
 */
const factChanges: Record<string, (diff: Diff) => string | undefined> = {
	care_phase_changed: (diff) => fromTo(diff, 'status', engagementStatusText),
	engagement_reopened: (diff) => fromTo(diff, 'status', engagementStatusText),
	engagement_completed: (diff) => {
		const move = fromTo(diff, 'status', engagementStatusText);
		const reason = side(diff.endingReasonAfter, labelFrom(endingReasons));
		return move && reason ? `${move}. Reason: ${reason}` : move;
	},
	kind_changed: (diff) => fromTo(diff, 'kind', kindLabel),
	// #2013: two calendar days; a first due date's before side is null,
	// and reads as "Not given", the summary card's own word for it (#2118).
	due_date_changed: (diff) => fromTo(diff, 'dueDate', formatCalendarDay, formatCalendarDay, 'Not given'),
	birth_outcome_recorded: (diff) =>
		fromTo(
			diff,
			'birthOutcome',
			outcomeLabel(diff.pregnancyEndedOnAfter),
			outcomeLabel(diff.pregnancyEndedOnBefore)
		)
};

/**
 * The same facts on the Engagement record's own log (#3105), said the way a
 * person would: what it became, or what it changed from and to. The page is
 * headed with its Client, so no sentence names her.
 */
const ownFactChanges: Record<string, (diff: Diff) => string | undefined> = {
	care_phase_changed: (diff) => {
		const status = side(diff.statusAfter, engagementStatusText);
		return status && `Care became ${status}`;
	},
	engagement_reopened: (diff) => {
		const status = side(diff.statusAfter, engagementStatusText);
		return status && `Care reopened as ${status}`;
	},
	engagement_completed: (diff) => {
		const reason = side(diff.endingReasonAfter, labelFrom(endingReasons));
		return reason && `Care ended. Reason: ${reason}`;
	},
	kind_changed: (diff) => {
		const before = side(diff.kindBefore, kindLabel);
		const after = side(diff.kindAfter, kindLabel);
		return before && after && `Type of care changed from ${before} to ${after}`;
	},
	due_date_changed: (diff) => {
		if (diff.dueDateAfter === null) return 'Due date removed';
		const after = side(diff.dueDateAfter, formatCalendarDay);
		const before = side(diff.dueDateBefore, formatCalendarDay);
		if (after === undefined || before === undefined) return after && before;
		return diff.dueDateBefore === null ? `Due date set to ${after}` : `Due date changed from ${before} to ${after}`;
	},
	birth_outcome_recorded: (diff) => {
		const after = side(diff.birthOutcomeAfter, outcomeLabel(diff.pregnancyEndedOnAfter));
		const before = side(diff.birthOutcomeBefore, outcomeLabel(diff.pregnancyEndedOnBefore));
		if (after === undefined || before === undefined) return after && before;
		return diff.birthOutcomeBefore === null ? `Birth outcome recorded: ${after}` : `Birth outcome changed from ${before} to ${after}`;
	}
};

function factChangeText(row: ActivityEntry, isOwnRecord: boolean): string | undefined {
	if (isOwnRecord) return row.diff ? ownFactChanges[row.action]?.(row.diff) : undefined;
	const change = row.diff ? factChanges[row.action]?.(row.diff) : undefined;
	return change ? `${staffActivityPhrase(row.action, row.subjectName)}: ${change}` : undefined;
}

/**
 * The Invoices, Clients and Contracts downloads' line (#2871, #2891, #2954): what left, from the row's diff, after the row's own words.
 */
function exportedText(row: ActivityEntry): string | undefined {
	const detailOf = {
		invoices_exported: invoicesExportedDetail,
		clients_exported: clientsExportedDetail,
		contracts_exported: contractsExportedDetail
	}[row.action];
	const detail = detailOf && row.diff ? detailOf(row.diff) : undefined;
	return detail ? `${staffActivityPhrase(row.action)}. ${detail}` : undefined;
}

/**
 * The two staff surfaces' event text: the server's own `detail` sentence
 * when the entry carries one (#887), a fact's before and after when the
 * diff carries both (#1423), and the row's own words otherwise (#2006,
 * `staffActivityPhrases.ts`), which name the Client, the staff member or
 * the setting the row is about. The subject's name is in the sentence
 * rather than a fourth column: the ledger's three columns (When, What,
 * Who) are the design brief's own.
 *
 * A `detail` sentence wins outright: it is the server's own finished
 * prose about the row, and it already names the people in it.
 */
function staffEventText(row: ActivityEntry, timeZone: string, isOwnRecord = false): string {
	const visit = movedVisitText(row, timeZone);
	if (row.detail) {
		return visit && row.detail.startsWith(DETAIL_VISIT_LEAD) ? visit + row.detail.slice(DETAIL_VISIT_LEAD.length) : row.detail;
	}
	const move =
		row.reassignedFromName && row.reassignedToName ? { from: row.reassignedFromName, to: row.reassignedToName } : undefined;
	const onCallRule = row.action === 'practice_on_call_changed' ? onCallRuleChangeWords(row.diff) : undefined;
	const own = isOwnRecord ? ownRecordPhrase(row.action, { visit, move, booking: addedVisitBooking(row, timeZone) }) : undefined;
	return (
		onCallRule ??
		factChangeText(row, isOwnRecord) ??
		exportedText(row) ??
		own ??
		staffActivityPhrase(row.action, row.subjectName, visit, move)
	);
}

/**
 * Which Visit an added-Visit row is about (#3105): the day it is booked for,
 * or that it has none yet. A row written before the diff carried it has
 * neither, and says only that a Visit was added.
 */
function addedVisitBooking(row: ActivityEntry, timeZone: string): string | undefined {
	if (row.action !== 'visit_logged' || !row.diff || !('visitScheduledAt' in row.diff)) return undefined;
	const scheduledAt = row.diff.visitScheduledAt;
	return typeof scheduledAt === 'string' ? `for ${formatInstantWithClock(scheduledAt, timeZone)}` : 'with no date yet';
}

const DETAIL_VISIT_LEAD = 'Visit';

/**
 * Which Visit a reassignment moved (#2666), by the date it had then, or,
 * for one with no date, by when it was added, which never changes. The
 * Practice-wide feed sends the two instants as fields; the Engagement
 * ledger sends them in the diff. A row written before #2666 has neither
 * and keeps its words.
 */
function movedVisitText(row: ActivityEntry, timeZone: string): string | undefined {
	if (row.action !== 'visit_reassigned') return undefined;
	const scheduledAt = row.visitScheduledAt ?? row.diff?.visitScheduledAt;
	if (typeof scheduledAt === 'string') return `Visit on ${formatInstantWithClock(scheduledAt, timeZone)}`;
	const addedAt = row.visitAddedAt ?? row.diff?.visitCreatedAt;
	if (typeof addedAt === 'string') return `Visit not yet scheduled (added ${formatInstantWithSeconds(addedAt, timeZone)})`;
	return undefined;
}

/**
 * Whether the ledger row reads a clock time: its When column, or the Visit it moved.
 */
export function hasLedgerRowClockTime(row: ActivityEntry, now: Date = new Date()): boolean {
	return hasClockTime(row.createdAt, now) || movedVisitText(row, 'UTC') !== undefined;
}

/**
 * One column, shaped to satisfy DataTable's own `Column<T>` structurally
 * (that type is local to DataTable.svelte, not exported -- a plain object
 * literal matching its shape is how every other Column-typed value in
 * this codebase is built).
 */
interface LedgerColumn {
	label: string;
	accessor: (row: ActivityEntry) => string;
	variant: 'meta' | 'body' | 'muted';
	datetimeAccessor?: (row: ActivityEntry) => string;
	wraps?: boolean;
}

/**
 * The brief's own three columns (#433's amendment), in the brief's own
 * order -- When, What, Who -- built once so the hub feed, the staff
 * Engagement ledger and the Client portal's own disclosure render the
 * identical treatment rather than three hand-typed literals free to drift.
 * The What column is `staffEventText`'s: the server's `detail` sentence
 * when there is one (#887), and otherwise the row's own words (#2006).
 * The When column's `datetimeAccessor` is ADR-0022's own requirement:
 * `row.createdAt` is already the raw instant, so the rendered `<time>`
 * carries it as its machine-readable value even while accessor shows the
 * relative-or-absolute display string.
 *
 * #708: the What column's text is the one thing a caller may substitute,
 * because it is the one thing that differs by who is reading -- the
 * Client portal passes `clientActivityLedgerColumns` below. It is a
 * parameter rather than a post-hoc rewrite of the returned array, so
 * neither caller has to find its column by matching the display copy
 * "What", which is a heading a design change is free to reword.
 * Everything else stays built once here, which is the point of the
 * module.
 *
 * The What column is DataTable's one wrapping column (#2091) on every
 * ledger: the sentence takes the room When and Who leave and wraps there,
 * so a ledger's floor is those two facts beside the sentence's longest
 * word, not its longest line. #2098 began it on the Engagement page and
 * #2112 made it every ledger's, so no caller chooses.
 */
export function activityLedgerColumns(
	timeZone: string,
	describeEvent: (row: ActivityEntry) => string = (row) => staffEventText(row, timeZone)
): LedgerColumn[] {
	return [
		{
			label: 'When',
			accessor: (row) => formatActivityTimestamp(row.createdAt, timeZone),
			variant: 'meta',
			datetimeAccessor: (row) => row.createdAt
		},
		{ label: 'What', accessor: describeEvent, variant: 'body', wraps: true },
		{ label: 'Who', accessor: (row) => row.actorName, variant: 'muted' }
	];
}

/**
 * The Engagement record's log line for an entry: the same sentence the
 * What column reads.
 */
export function activityEventText(row: ActivityEntry, timeZone: string): string {
	return staffEventText(row, timeZone, true);
}

const DEFAULT_ACTIVITY_ICON: IconName = 'clock-counter-clockwise';

/**
 * The icon for each family of actions, by the action's leading words; the
 * first that matches wins.
 */
const ACTIVITY_ICONS: readonly (readonly [prefix: string, icon: IconName])[] = [
	['visit_', 'calendar-blank'],
	['birth_outcome_', 'notebook'],
	['birth_plan_', 'clipboard-text'],
	['care_plan_', 'clipboard-text'],
	['offer_', 'handshake'],
	['contract_amount_', 'hand-coins'],
	['contractor_fee_', 'hand-coins'],
	['contract_', 'signature'],
	['invoice_', 'receipt'],
	['payment_', 'receipt'],
	['credits_', 'receipt'],
	['on_call_', 'phone-call'],
	['coverage_gap_', 'phone-call'],
	['doula_', 'users'],
	['portal_', 'user-check']
];

/**
 * The icon a log line wears for its action: its family's, and the clock for
 * an action this build has not met.
 */
export function activityIcon(action: string): IconName {
	return ACTIVITY_ICONS.find(([prefix]) => action.startsWith(prefix))?.[1] ?? DEFAULT_ACTIVITY_ICON;
}

/**
 * The same three columns, with the What column reading the Client
 * register's own fixed phrase for the action instead of the staff-facing
 * humanizer (#708). The Client portal's disclosure is the one caller.
 *
 * `row.detail` is not consulted here, and that is structural rather than
 * incidental: #887's sentence is staff-register prose that names
 * individual Doulas ("Visit reassigned from <one Doula> to <another>"),
 * which is exactly the half of GLOSSARY.md's Activity entry
 * portal.ActivityHandler's own actor redaction exists to hold. No portal
 * reader can send one today -- activityfeed.Entry has no such field --
 * but that handler redacts the actor's name and nothing else, so a column
 * that fell back to `detail` would leak the moment one did.
 */
export function clientActivityLedgerColumns(timeZone: string): LedgerColumn[] {
	return activityLedgerColumns(timeZone, (row) => clientActivityPhrase(row.action));
}

/**
 * How many of the newest entries a ledger shows on a page that is not
 * the ledger's own: the Overview's Recent activity (#2006, the drawing's
 * eight) and the Engagement page's Activity (#2105). One number, so the
 * two read alike.
 */
export const RECENT_ACTIVITY_ROWS = 8;

/**
 * One page of the Practice-wide feed (#486 AC1), newest first.
 */
export async function loadPracticeActivityPage(
	fetcher: Fetcher,
	practiceId: string,
	cursor: string
): Promise<CursorPage<ActivityEntry>> {
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
	const response = await fetcher(`/api/practices/${practiceId}/activity${query}`);
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return (await response.json()) as CursorPage<ActivityEntry>;
}

/** The kind an Engagement's Activity is narrowed to by the BFF (#2755):
 * none is every entry. */
export type ActivityKind = '' | 'care' | 'money' | 'doulas';

/**
 * The record's Activity filter, in the words it shows.
 */
export const ACTIVITY_KINDS: readonly { kind: ActivityKind; label: string }[] = [
	{ kind: '', label: 'All' },
	{ kind: 'care', label: 'Care and Visits' },
	{ kind: 'money', label: 'Contract and money' },
	{ kind: 'doulas', label: 'Doulas and on call' }
];

/** One page of one Engagement's own ledger (#486 AC4), the staff side --
 * engagement.ListActivityHandler, unchanged by #486. */
export async function loadEngagementActivityPage(
	fetcher: Fetcher,
	reference: EngagementReference,
	cursor: string,
	kind: ActivityKind = ''
): Promise<CursorPage<ActivityEntry>> {
	const parameters = [cursor && `cursor=${encodeURIComponent(cursor)}`, kind && `kind=${kind}`].filter(Boolean);
	const query = parameters.length > 0 ? `?${parameters.join('&')}` : '';
	const response = await fetcher(
		`/api/practices/${reference.practiceId}/engagements/${reference.engagementId}/activity${query}`
	);
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return (await response.json()) as CursorPage<ActivityEntry>;
}

/** One page of the same Engagement's ledger, read from the Client portal
 * (#486 AC5) -- portal.ActivityHandler, behind the closed disclosure. */
export async function loadPortalActivityPage(
	fetcher: Fetcher,
	engagementId: string,
	cursor: string
): Promise<CursorPage<ActivityEntry>> {
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
	const response = await fetcher(`/api/portal/engagements/${engagementId}/activity${query}`);
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return (await response.json()) as CursorPage<ActivityEntry>;
}
