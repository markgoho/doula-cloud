/**
 * The reads and writes behind the Staff Engagement page that the page
 * itself used to own (#695, #841).
 *
 * That route is 780 lines and fetches seven sections, and its only
 * interface was the rendered page: a spec had to stub every endpoint and
 * render everything to assert anything, so the one that exists answers
 * six of the seven with a 403 and exercises the due-date summary alone.
 * What is here is what the page was doing by hand -- building URLs,
 * reading a refusal, reversing a page of Messages, deciding that an Offers
 * refusal means "not permitted" rather than "broken". Each is now a
 * function a test can call.
 *
 * #841 moved the page's own writes in too -- sending a portal invite,
 * adding and reassigning a Visit, sending a Message and downloading its
 * attachment -- so the page holds no raw `apiFetchWithSession` call of its
 * own; each is a `SectionState.load`/`mutate` callback around one of these
 * functions instead of a hand-written `catch (error_) { ... instanceof
 * Error ... }` block.
 *
 * What is deliberately *not* here: the Contract, Invoice and Plan
 * sections. Those already delegate to `contract.ts`, `invoice.ts` and
 * `planInstance.ts`; all the page adds is a try/catch that turns a thrown
 * error into that section's own message. Lifting those five-line wrappers
 * into this module would create exactly the pass-through modules #695's
 * first change deleted thirteen of.
 */

import type { Fetcher } from './fetcher.js';
import type { ClientStanding } from './clientStanding.js';
import type { Tonight } from './onCall.js';
import type { PortalAccessState, PortalInviteDelivery } from './portalInvite.js';

import { NO_DOULA_YET_LABEL } from './engagementRequest.js';
import { refusalError, refusalOrConfirmable, type Refusal } from './formErrors.js';
import type { CursorPage } from './paginatedList.svelte.js';
import { formatCalendarDay } from './dates.js';
import { feePaidLine } from './doulaFee.js';
import type { PaymentMethod } from './invoice.js';
import { formatMoney } from './money.js';
import type { NonEmpty, ReadonlyNonEmpty } from './nonEmpty.js';
import { readRoute, routeRequest } from './bffRoute.js';

const CREATE_VISIT = 'POST /api/practices/{practiceId}/engagements/{engagementId}/visits' as const;
const REASSIGN_VISIT = 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}' as const;

/** Which Engagement, at which Practice. Passed as one value because every
 * function here needs both and neither is ever meaningful alone. */
export interface EngagementReference {
	practiceId: string;
	engagementId: string;
}

export interface EngagementSummary {
	engagementId: string;
	clientId: string;
	/** The conversation name the page's sentences use: preferred, else
	 * given. */
	clientName: string;
	/** The page's title (#2004): her own Client record's title, preferred
	 * name or else given and family names together. */
	clientDisplayName: string;
	status: string;
	createdAt: string;
	/** ADR-0015's own fact (#874): what the Practice sold, 'birth' or
	 * 'postpartum'. Never absent -- engagements.kind is NOT NULL -- and
	 * staff-only: `kindLabel` (engagementRequest.ts) is the one place the
	 * two words are printed, and never on a portal route. */
	kind: string;
	dueDate?: string;
	/** The target statuses this caller may move the Engagement to from
	 * its current status (#253, ADR-0015) -- always present, empty when
	 * her role or the current status admits no move. The hub renders
	 * exactly these, never a hand-copied role table of its own. */
	statusMoves: string[];
	/** ADR-0015's birth outcome (#293) -- `live_birth`, `loss` or
	 * `unknown`, absent until a Practice records it. Staff-only: the
	 * portal's own Engagement read (portal.Detail) does not carry it,
	 * and nothing in `routes/portal/` reads this field. */
	birthOutcome?: string;
	/** The date the pregnancy ended, `YYYY-MM-DD` (#293) -- recorded with
	 * the outcome, and distinct from the day a Staff member typed it in.
	 * Absent for an `unknown` outcome, and for one not yet recorded. */
	pregnancyEndedOn?: string;
	/** Who recorded the pair held now, and when (#3036), from the activity
	 * row behind it. Absent when no row carries it. */
	birthOutcomeRecordedBy?: string;
	birthOutcomeRecordedAt?: string;
	/** Whether a Birth Plan can be started here, and whether the Client is
	 * shown one (#2277, #2317): the BFF's two answers to ADR-0015's rule,
	 * so the hub holds no copy of it. */
	offersBirthPlanToStart: boolean;
	offersBirthPlan: boolean;
	/** Whether a Doula on the Engagement has an agreed fee (#2492), so the
	 * Doula fees section stands from the screen's first frame. Answered
	 * only for an Owner or Admin; false for anyone else. */
	hasDoulaFees: boolean;
	/** Whether the Care Plan, the Birth Plan and the Contract each exist
	 * (#2591), so the hub asks for the ones that do and a missing record
	 * is never read to answer 404. */
	hasCarePlan: boolean;
	hasBirthPlan: boolean;
	hasContract: boolean;
	/** Whether each of these exists on the Engagement (#2755), so the sections'
	 * order is settled on first paint, empty ones last, before their own reads
	 * land. `hasOffers` is answered only for an Owner or an Admin. */
	hasVisits: boolean;
	hasMessages: boolean;
	hasInvoices: boolean;
	hasOffers: boolean;
	/** The on-call days as two calendar days in the Practice's zone, both
	 * inclusive; absent where the Engagement has none. */
	onCallWindow?: { from: string; to: string };
	/** Who holds the birth for the rest of the Practice's today (#2755), so the
	 * header says "Nobody on call tonight" on first paint. Absent where today
	 * is outside the birth's days. */
	tonight?: Tonight;
	/** The Note typed on the Request that started this Engagement (#2597):
	 * what was written, by whom, and when. Answered only for an Owner or
	 * an Admin, and absent when no note was written. */
	startNote?: { text: string; writtenBy: string; writtenAt: string };
	/** The Client's portal-invite state (#255), using the same
	 * derivation the Clients list's own ClientListItem.portalInviteStatus
	 * carries -- absent when she has never been invited. */
	clientPortalInviteStatus?: PortalAccessState;
	/** The latest send of a live invitation, present only while
	 * clientPortalInviteStatus is `invited`. */
	clientPortalInviteDelivery?: PortalInviteDelivery;
	/** Mirrors ClientListItem.emailSuppressed (#785, ADR-0029): whether
	 * the Client's address is currently suppressed. */
	clientEmailSuppressed?: boolean;
	/** Whether the Client has an email address on file at all -- absent
	 * on an older cached response, which reads as "has one" (the
	 * pre-#255 assumption). A Client with none cannot be invited to the
	 * portal at all. */
	clientHasEmail?: boolean;
	/** The Client record's standing (#2990): an erased one is offered no
	 * new Contract. Absent on an older cached response, which reads live. */
	clientStanding?: ClientStanding;
	/** Whether Clients can pay this Practice at all (#270), sourced from
	 * practices.stripe_connect_card_payments_status being 'active'. A
	 * standing fact InvoiceSection reads before ever showing the Create
	 * Invoice form -- absent on an older cached response, which reads as
	 * "can pay" so a stale cache never manufactures a block that isn't
	 * real. */
	clientsCanPay?: boolean;
	/** Who is on this Engagement (#1598): each Doula who holds an open,
	 * granted Attachment on it, in the order they were attached. Always
	 * present, and empty where nobody is on it yet. */
	doulas: AttachedDoula[];
	/** Whether the BFF would put this reader on the Engagement now
	 * (#1598): she is a Doula whom no Offer has to attach (an employee, or
	 * a holder of Owner or Admin under each Employment type, #1625), the
	 * Engagement has not completed, and she is not on it. The hub draws
	 * "Put me on this work" off this and holds no copy of the rule,
	 * the arrangement `statusMoves` has with the status endpoint. */
	canAttachSelf: boolean;
	/** Whether the Client's standing admits a new Doula (#3112): false once
	 * she is erased, and the hub then offers no way to put anyone on. */
	canAddDoulas: boolean;
	/** The reader's own agreed fee on this Engagement (#2003): the fee an
	 * accepted Offer copied onto her Attachment, and the Practice's day she
	 * accepted it. Absent when she holds none -- an employee, an Owner, and
	 * anyone not on the Engagement. ADR-0008 gives a contractor this and
	 * never the Practice's price. */
	yourFee?: AgreedFee;
	/** The names of the Doulas whose Attachments ended with the work, newest
	 * first (#2755): served on a completed Engagement alone, where `doulas`
	 * is empty because completion ends every Attachment. Absent otherwise. */
	pastDoulas?: string[];
}

/**
A Doula's own agreed fee. Mirrors the Go BFF's engagement.AgreedFee.
*/
export interface AgreedFee {
	amountCents: number;
	/** The Offer's terms she accepted with the fee (#2269), absent when
	 * the Offer had none. */
	terms?: string;
	/**
	`YYYY-MM-DD`, the Practice's calendar day (ADR-0036).
	*/
	acceptedOn: string;
	/** The Fee Payment standing against this fee (#2755), the same three
	 * fields her Offers inbox carries as `feePaid`. Absent until one is
	 * recorded, and once it is reversed. Her own fee's alone. */
	paid?: { amountCents: number; method: PaymentMethod; paidOn: string };
}

/** The fee under "Your fee" (#2003): the amount, the day she accepted the
 * Offer under it, so she can tell which Offer it was from the Contract's
 * own day. */
export function yourFeeValue(fee: AgreedFee): string {
	return formatMoney(fee.amountCents, 'USD');
}

/**
A row of the "Your fee" block, with the muted line a value may carry under it.
*/
export interface FeeRow {
	label: string;
	value: string;
	note?: string;
}

/** What this Practice pays her for this birth, whether it has been paid
 * (#2755), and the terms she accepted with it (#2269). */
export function yourFeeRows(fee: AgreedFee): FeeRow[] {
	return [
		{ label: 'Your fee', value: yourFeeValue(fee), note: `You accepted the Offer on ${formatCalendarDay(fee.acceptedOn)}.` },
		{ label: 'Paid', value: fee.paid ? feePaidLine(fee.paid) : 'Not paid yet' },
		...(fee.terms ? [{ label: 'Your terms', value: fee.terms }] : [])
	];
}

/**
The one line under "Your fee": whose money it is, and where the Client's agreement is.
*/
export const YOUR_FEE_LINE = "What this Practice pays you for this birth. The Client's Contract is below.";

/**
A recorded birth outcome as a line of the section list says it.
*/
export function birthOutcomeWords(outcome: string): string {
	return outcome === 'unknown' ? 'Not known how the pregnancy ended.' : birthOutcomeLabel(outcome);
}

/** One Doula on an Engagement. Mirrors the Go BFF's
 * engagement.AttachedDoula. */
export interface AttachedDoula {
	staffId: string;
	name: string;
	/** How many of her Visits on this Engagement have not happened: dated
	 * later than now, or not dated at all (#2596, #2665). */
	openVisits: number;
}

/** Who is on an Engagement, as both the Engagement read and the
 * self-attach write answer it. */
export type WhoIsOn = Pick<EngagementSummary, 'doulas' | 'canAttachSelf'>;

/**
 * The summary row that says who is on an Engagement, or `undefined`
 * where there is nothing true to say: a completed Engagement holds no
 * Attachment (completion ends each one), so it names the Doulas whose
 * Attachments ended with the work (#2755), and "No Doula" promises a
 * Doula that a completed Engagement will not get. The words are
 * engagementRequest.ts's own, so the Start work form (#1596), the Clients
 * list (#1597) and this row say one thing.
 */
export function doulaSummaryItem(
	doulas: AttachedDoula[],
	status: string,
	pastDoulas: readonly string[] = []
): { label: string; names: string[] } | undefined {
	if (doulas.length === 0) {
		if (status !== 'completed') return { label: 'Doula', names: [NO_DOULA_YET_LABEL] };
		if (pastDoulas.length === 0) return undefined;
		return { label: pastDoulas.length === 1 ? 'Doula' : 'Doulas', names: [...pastDoulas] };
	}
	return {
		label: doulas.length === 1 ? 'Doula' : 'Doulas',
		names: doulas.map((doula) => doula.name)
	};
}

const NAMED_BEFORE_OTHERS = 3;

/**
 * The Doula row's question and its button (#2569). With nobody on, the
 * person chosen is the Doula. With somebody on, saving keeps them and
 * adds the one chosen, so the question names who stays: a form that
 * said "the Doula" read as a swap.
 */
export function attachDoulaWords(doulas: readonly AttachedDoula[]): { question: string; button: string } {
	if (doulas.length === 0) return { question: 'Who is the Doula?', button: 'Save the Doula' };
	const names = doulas.slice(0, NAMED_BEFORE_OTHERS).map((doula) => doula.name);
	const others = doulas.length - names.length;
	let named = names[0];
	if (others > 0) named = `${names.join(', ')} and ${others} ${others === 1 ? 'other' : 'others'}`;
	else if (names.length > 1) named = `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
	return { question: `Who joins ${named}?`, button: 'Add this Doula' };
}

export function ownAttachmentURL(reference: EngagementReference): string {
	return `${engagementURL(reference)}/attachments/me`;
}

async function changeWhoIsOn(fetcher: Fetcher, url: string, method: 'PUT' | 'DELETE'): Promise<WhoIsOn> {
	const response = await fetcher(url, { method });
	if (!response.ok) throw await refusalError(response);
	const { doulas, canAttachSelf } = (await response.json()) as WhoIsOn;
	return { doulas, canAttachSelf };
}

/**
 * Puts the reader on the Engagement (#1598): "Put me on this
 * Engagement". `PUT`, no body and no `Idempotency-Key`: the only person
 * it can attach is the person who pressed, and a second press by a person
 * already on it writes nothing and answers the same 200
 * (docs/api-design.md rule 4).
 */
export async function attachSelf(fetcher: Fetcher, reference: EngagementReference): Promise<WhoIsOn> {
	return changeWhoIsOn(fetcher, ownAttachmentURL(reference), 'PUT');
}

/**
 * Puts a named Doula on the Engagement (#2230): the Doula row's Change,
 * for an Owner or an Admin. `PUT` at the Doula's own path, no body and no
 * `Idempotency-Key`: a Doula already on it is a 200 that writes nothing
 * (docs/api-design.md rule 4).
 */
export async function attachDoula(
	fetcher: Fetcher,
	reference: EngagementReference,
	staffId: string
): Promise<WhoIsOn> {
	return changeWhoIsOn(fetcher, `${engagementURL(reference)}/attachments/${encodeURIComponent(staffId)}`, 'PUT');
}

/** Takes a Doula off an Engagement (#2596). An Owner or an Admin only; the
 * BFF refuses anyone else whatever this page drew. */
export async function takeOffDoula(
	fetcher: Fetcher,
	reference: EngagementReference,
	staffId: string
): Promise<WhoIsOn> {
	return changeWhoIsOn(fetcher, `${engagementURL(reference)}/attachments/${encodeURIComponent(staffId)}`, 'DELETE');
}

/** The confirm dialog's words for taking a Doula off (#2596). Names repeat
 * because product copy uses no pronoun for a person. */
export function takeOffWords(doula: AttachedDoula, isSelf: boolean): { title: string; consequence: string; confirm: string } {
	let open = '';
	if (doula.openVisits === 1) {
		open = ` ${doula.name} still has 1 Visit that hasn't happened yet. It stays with ${doula.name} until you reassign it.`;
	} else if (doula.openVisits > 1) {
		open = ` ${doula.name} still has ${doula.openVisits} Visits that haven't happened yet. They stay with ${doula.name} until you reassign them.`;
	}
	return {
		title: `Remove ${doula.name} from this work?`,
		consequence: `${isSelf ? '' : `We will email ${doula.name} to say so.`}${open}`.trim() || `${doula.name} can be added back later.`,
		confirm: `Remove ${doula.name}`
	};
}

/**
The status line after a Doula is taken off (#2596).
*/
export function takenOffMessage(doula: AttachedDoula, isSelf: boolean): string {
	let left = '';
	if (doula.openVisits === 1) {
		left = ` 1 Visit that hasn't happened yet is still ${doula.name}'s. Reassign it under Visits.`;
	} else if (doula.openVisits > 1) {
		left = ` ${doula.openVisits} Visits that haven't happened yet are still ${doula.name}'s. Reassign each one under Visits.`;
	}
	return `${doula.name} is removed from this work.${isSelf ? '' : ` We emailed ${doula.name} to say so.`}${left}`;
}

/** What the hub says to "End care" while no birth outcome is
 * recorded (#2199): ADR-0015 completes no Engagement without one, and
 * 'unknown' is an outcome too. The same words as the BFF's own refusal
 * (engagement.MsgBirthOutcomeFirst), which a stale page still meets. */
export const OUTCOME_BEFORE_COMPLETION =
	'Record what happened to the pregnancy first. If the Practice never learned, that is an answer too.';

/** What the Birth outcome section says to "Remove this record" on a
 * completed Engagement (#2308): 00094 keeps an outcome on every completed
 * row, so reopening comes first. The same words as the BFF's own refusal
 * (engagement.MsgOutcomeKeptOnCompleted), which a stale page still meets. */
export const OUTCOME_KEPT_ON_COMPLETED =
	'Completed work keeps its birth outcome. Reopen it first, then remove the record.';

/** ADR-0015's six named reasons a completed Engagement may carry, in the
 * order the hub's radio group offers them. */
export const endingReasons: NonEmpty<{ value: string; label: string }> = [
	{ value: 'care_complete', label: 'The work finished as agreed' },
	{ value: 'client_withdrew', label: 'The Client chose to stop' },
	{ value: 'practice_ended', label: 'The Practice ended it' },
	{ value: 'transferred', label: 'The Client moved to another provider' },
	{ value: 'no_response', label: 'The Client stopped answering' },
	{ value: 'entered_in_error', label: 'Added by mistake' }
];

export interface Visit {
	visitId: string;
	staffId: string;
	staffName: string;
	createdAt: string;
	/** When the Visit itself happens, distinct from createdAt (#250) --
	 * absent for a Visit not yet scheduled. */
	scheduledAt?: string;
	/** Free-text notes any Staff member who may read this Visit may also
	 * write (#251). `undefined` for a Visit that has never had notes
	 * written -- distinct from `''`, a Visit whose notes were written and
	 * then deliberately cleared. */
	notes?: string;
	/** When the Visit began and how long it lasted, as given by whoever
	 * recorded it (#3472). Absent until recorded. */
	startedAt?: string;
	durationMinutes?: number;
	/** ADR-0015's derived Visit type (#281). Never chosen and never
	 * stored: the BFF computes it fresh on every read from this Visit's
	 * own instant and the Engagement's pregnancy-end date, so this screen
	 * renders it rather than deriving its own copy of the same rule. */
	type: 'prenatal' | 'birth' | 'postpartum';
	/** A booked Visit whose Doula has been taken off this Engagement
	 * (#2596). It stays hers until someone reassigns it. */
	isOffEngagement: boolean;
}

/** What Staff screens say beside a booked Visit whose Doula was taken off
 * its Engagement (#2596). */
export const NO_LONGER_ON_THIS_ENGAGEMENT = 'Removed';

/**
What the Schedule says of a booked Visit whose Doula was removed: the name its filter has.
*/
export const NEEDS_A_DOULA = 'Needs a Doula';

/** A Visit's Doula as a Staff list names her: her name, and the flag where
 * she is no longer on the Engagement. */
export function visitDoulaText(name: string, isOffEngagement: boolean): string {
	return isOffEngagement ? `${name} (${NO_LONGER_ON_THIS_ENGAGEMENT})` : name;
}

/** The word a Staff screen shows for an Engagement's status (#1512): one
 * table for the Clients list, the Client's page, the Engagement's page
 * and the activity ledger, so the same status never reads "intake" on
 * one screen and "Intake" on the next. A Client reads her own words
 * instead (`clientRegister.engagementStatusLabel`). A status this build
 * has not met yet prints as stored, `visitTypeLabel`'s fallback. */
export function engagementStatusText(status: string): string {
	return { intake: 'Intake', active: 'Active', completed: 'Completed' }[status] ?? status;
}

/** The phase of care that has not ended, in the words a sentence about it
 * uses: the glossary's `intake` and `active`. */
export function carePhaseWords(status: string): string {
	return { intake: 'in intake', active: 'active' }[status] ?? status;
}

/** The label a Visit type reads as, falling back to the raw enum value so
 * an enum this build has not met yet still prints something -- the same
 * fallback `kindLabel` (engagementRequest.ts) uses, and #262's own rule:
 * a raw enum value never reaches the screen. */
export function visitTypeLabel(type: string): string {
	return { prenatal: 'Prenatal', birth: 'Birth', postpartum: 'Postpartum' }[type] ?? type;
}

/**
 * The only two facts these functions need about a Message: which one it
 * is, and whether it carries an image.
 *
 * Structural on purpose, and narrower than the Message the thread
 * renders. That type lives on `MessageThread.svelte`, and a `.ts` module
 * importing a component for a type would drag a Svelte compile into
 * anything that touches it -- including a unit test that only wants to
 * check a cursor. Callers pass their own richer type and it satisfies
 * this.
 */
export interface MessageReference {
	messageId: string;
	attachmentContentType?: string;
}

export function engagementURL({ practiceId, engagementId }: EngagementReference): string {
	return `/api/practices/${practiceId}/engagements/${engagementId}`;
}

export function visitsURL(reference: EngagementReference): string {
	return `${engagementURL(reference)}/visits`;
}

export function messagesURL(reference: EngagementReference): string {
	return `${engagementURL(reference)}/messages`;
}

export function portalInviteURL(reference: EngagementReference): string {
	return `${engagementURL(reference)}/portal-invite`;
}

export function kindURL(reference: EngagementReference): string {
	return `${engagementURL(reference)}/kind`;
}

/**
 * Changes what the Practice sold (#874, ADR-0015): 'birth' or
 * 'postpartum', mutable in both directions for the life of the
 * Engagement. `PUT` and no `Idempotency-Key`: re-sending the kind the
 * Engagement already holds is a no-op (docs/api-design.md rule 4), the
 * same naturally-idempotent shape `recordBirthOutcome` uses for its own
 * PUT.
 */
export async function changeEngagementKind(
	fetcher: Fetcher,
	reference: EngagementReference,
	kind: string
): Promise<Pick<EngagementSummary, 'kind'>> {
	const response = await fetcher(kindURL(reference), {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ kind })
	});
	if (!response.ok) throw await refusalError(response);
	return (await response.json()) as Pick<EngagementSummary, 'kind'>;
}

/**
 * Sets the Engagement's due date (#2013), a `YYYY-MM-DD` calendar day.
 * `PUT` and no `Idempotency-Key`, the same naturally-idempotent shape
 * `changeEngagementKind` has. A refusal is thrown as a `RefusalError`, so
 * one naming the `dueDate` field lands on the date boxes through
 * `orThrownErrors`.
 */
export async function changeEngagementDueDate(
	fetcher: Fetcher,
	reference: EngagementReference,
	dueDate: string
): Promise<{ dueDate: string }> {
	const response = await fetcher(`${engagementURL(reference)}/due-date`, {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ dueDate })
	});
	if (!response.ok) throw await refusalError(response);
	const body = (await response.json()) as { dueDate: string };
	return { dueDate: body.dueDate };
}

/**
 * The Engagement itself. The one blocking read on this route: without it
 * there is no page, which is why it is the only section that runs in
 * `+page.ts`'s load rather than after mount.
 *
 * Throws on a refusal, so SvelteKit's load turns it into the route's
 * error boundary rather than the page holding its own error string.
 */
export async function loadEngagement(
	fetcher: Fetcher,
	reference: EngagementReference
): Promise<EngagementSummary> {
	const response = await fetcher(engagementURL(reference));
	if (!response.ok) throw await refusalError(response);
	return (await response.json()) as EngagementSummary;
}

/** A page of Visits (#2755). `upcoming` is every Visit still to come and
 * every unscheduled one, soonest first and unscheduled last, on the first
 * page and empty after it; `earlier` is the Earlier run, Visits before now
 * newest day first, paged by the cursor. The first page also names the Visit
 * that is next and the one that was last (#2991), over every Visit.
 *
 * `items` is the Earlier run as the BFF sends it, and `earlier` is the same run. */
export type VisitsPage = CursorPage<Visit> & {
	upcoming: Visit[];
	earlier: Visit[];
	next?: Visit;
	last?: Visit;
};

/**
 * One page of Visits from the BFF (#446, #2755): the Earlier run by the day
 * of the Visit, and on the first page the upcoming ones besides.
 *
 * Throws on a refusal so `PaginatedList` can catch it -- the shape all six
 * paging lists use.
 */
export async function loadVisitsPage(
	fetcher: Fetcher,
	reference: EngagementReference,
	cursor: string
): Promise<VisitsPage> {
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
	const response = await fetcher(`${visitsURL(reference)}${query}`);
	if (!response.ok) throw await refusalError(response);
	const wire = (await response.json()) as Omit<VisitsPage, 'upcoming' | 'earlier'> & { upcoming?: Visit[] };
	const upcoming = wire.upcoming ?? [];
	return { ...wire, upcoming, earlier: wire.items };
}

/**
 * One page of Messages, reversed.
 *
 * The BFF answers newest-first, like every other cursor list, but a
 * Message thread reads oldest-at-the-top -- so this is the one list on the
 * page whose paging is a prepend rather than an append, which is why it
 * does not use `PaginatedList`. The reversal lived inline in the route as
 * a bare `.toReversed()`, where nothing said why.
 */
export async function loadMessagesPage<M>(
	fetcher: Fetcher,
	reference: EngagementReference,
	cursor: string
): Promise<CursorPage<M>> {
	const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
	const response = await fetcher(`${messagesURL(reference)}${query}`);
	if (!response.ok) throw await refusalError(response);
	const page = (await response.json()) as CursorPage<M>;
	return { ...page, items: page.items.toReversed() };
}

/**
 * Moves the Engagement's status (#253). endingReason/endingNote matter
 * only when status is 'completed' -- the BFF ignores them for every
 * other target, but the page only ever sends them then. Returns the new
 * status and this caller's next set of moves, so the page can update
 * both without a second read.
 */
export async function changeEngagementStatus(
	fetcher: Fetcher,
	reference: EngagementReference,
	status: string,
	endingReason?: string,
	endingNote?: string
): Promise<Pick<EngagementSummary, 'status' | 'statusMoves'>> {
	const response = await fetcher(`${engagementURL(reference)}/status`, {
		method: 'PATCH',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ status, endingReason, endingNote })
	});
	if (!response.ok) throw await refusalError(response);
	return (await response.json()) as Pick<EngagementSummary, 'status' | 'statusMoves'>;
}

/**
 * ADR-0015's three birth outcomes, in the words that ADR itself defines
 * them with -- "the baby was born alive", "the pregnancy ended without a
 * living baby", "the Engagement ended and the Practice never learned".
 *
 * The wording is the decision here, not a label lookup. This is the one
 * question in the product that may be asked of a Practice about a
 * pregnancy that ended in a loss, so no option presumes a living baby
 * and none of them says "birth" as though a birth is what happened. The
 * order is best case, loss, never learned, because that is the order
 * ADR-0015 states them in and a reader scanning three radios should not
 * meet the loss first.
 */
export const BIRTH_OUTCOMES: ReadonlyNonEmpty<{ value: string; label: string; description: string }> = [
	{
		value: 'live_birth',
		label: 'The baby was born alive',
		description: 'Still the answer if the baby died later. A neonatal death is a separate, later event.'
	},
	{
		value: 'loss',
		label: 'The pregnancy ended without a living baby',
		description: 'Care after a loss carries on here, as the same work.'
	},
	{
		value: 'unknown',
		label: 'Not known how the pregnancy ended',
		description: 'For a Client who left before the end. No date is recorded with this answer.'
	}
];

/** The recorded outcome in the reader's words, or the stored value if
 * this build has not labeled it -- lenient for the reason `roleLabel` in
 * `roles.ts` gives. */
export function birthOutcomeLabel(outcome: string): string {
	return BIRTH_OUTCOMES.find((option) => option.value === outcome)?.label ?? outcome;
}

/**
 * The two facts the birth-outcome endpoint writes and answers with, and
 * who recorded them.
 */
export type BirthOutcomeFacts = Pick<
	EngagementSummary,
	'birthOutcome' | 'pregnancyEndedOn' | 'birthOutcomeRecordedBy' | 'birthOutcomeRecordedAt'
>;

/**
 * What a recorded outcome did to this Engagement, each line true for the
 * answer given. A postpartum Engagement has no on call days, Birth Plan or
 * due date, so only a live birth's line applies to it.
 */
export function birthOutcomeEffects(outcome: string, kind: string): string[] {
	const effects: string[] = [];
	if (kind === 'birth') {
		effects.push(
			'On call has ended.',
			outcome === 'live_birth'
				? 'A new Birth Plan is no longer offered.'
				: 'The Birth Plan is closed to the Client, and a new one is no longer offered.',
			'The due date and weeks along are no longer shown.'
		);
	}
	if (outcome === 'live_birth') effects.push('The record shows the day the baby was born.');
	return effects;
}

/** What is sent. `birthOutcome: null` clears a recorded pair, which the
 * BFF takes only as a correction; `correction` is the caller's explicit
 * acknowledgment that a frozen pair is being rewritten. */
export interface BirthOutcomeRequest {
	birthOutcome: string | null;
	pregnancyEndedOn?: string;
	correction?: boolean;
}

/**
 * What a birth-outcome write turned out to be: recorded, a refusal to
 * fix, or `BIRTH_OUTCOME_FROZEN` -- the press-through an Owner confirms.
 */
export type BirthOutcomeResult = Refusal | { kind: 'recorded'; facts: BirthOutcomeFacts };

export function birthOutcomeURL(reference: EngagementReference): string {
	return `${engagementURL(reference)}/birth-outcome`;
}

/**
 * Records what happened to the pregnancy, and when (#293, #943).
 *
 * `PUT` and no `Idempotency-Key`: the endpoint reads the row first and
 * answers a request for what is already there as a no-op, so a retry
 * writes nothing and raises no second audit row.
 *
 * The 409 is not folded into the error list. `BIRTH_OUTCOME_FROZEN` says
 * the pair is already recorded and that the same request re-sent with
 * `correction: true` goes through, which is a confirmation an Owner
 * presses through rather than something she can fix by retyping --
 * `refusalOrConfirmable` is the same reading #610's sign-in eviction
 * already gets, and the code is matched rather than its prose (#692),
 * because this endpoint's *other* 409 (a correction offered where
 * nothing is recorded) is not a press-through at all.
 */
export async function recordBirthOutcome(
	fetcher: Fetcher,
	reference: EngagementReference,
	request: BirthOutcomeRequest,
	/**
	 * The BFF's own field names (`engagement.BirthOutcomeRequest`'s json
	 * tags) mapped onto the caller's controls, so a refusal it names
	 * lands on the right one (#488). Defaulted to the empty map: a
	 * caller with no form -- the clear-what-was-recorded path -- has no
	 * control to point at, and those entries stay plain text.
	 */
	fieldIds: Record<string, string> = {}
): Promise<BirthOutcomeResult> {
	const response = await fetcher(birthOutcomeURL(reference), {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(request)
	});
	if (!response.ok) {
		return refusalOrConfirmable(response, fieldIds, 'BIRTH_OUTCOME_FROZEN');
	}
	/*
	 * Normalized to `undefined`, not passed through. `Detail` omits both
	 * fields when they are null (`omitempty`), but `BirthOutcomeResponse`
	 * does not -- a successful clear answers `birthOutcome: null`, and the
	 * page's own "is anything recorded?" test is `=== undefined`. Left as
	 * `null`, a cleared Engagement would go on rendering the recorded
	 * branch: the read-back, the Owner's correct and remove controls, and
	 * a next submit carrying `correction: true` onto an empty row, which
	 * the BFF answers with the 409 that is *not* a press-through. One
	 * shape reaches the page, whichever of the two endpoints it came from.
	 */
	const body = (await response.json()) as {
		birthOutcome?: string | null;
		pregnancyEndedOn?: string | null;
		birthOutcomeRecordedBy?: string;
		birthOutcomeRecordedAt?: string;
	};
	return {
		kind: 'recorded',
		facts: {
			birthOutcome: body.birthOutcome ?? undefined,
			pregnancyEndedOn: body.pregnancyEndedOn ?? undefined,
			birthOutcomeRecordedBy: body.birthOutcomeRecordedBy,
			birthOutcomeRecordedAt: body.birthOutcomeRecordedAt
		}
	};
}

/**
 * Sends a portal invite for this Engagement, returning the token the BFF
 * minted -- the page turns that into the sharable link, since building a
 * URL off `location.origin` belongs to the page, not this module.
 */
export async function sendPortalInvite(
	fetcher: Fetcher,
	reference: EngagementReference
): Promise<{ inviteToken: string }> {
	const response = await fetcher(portalInviteURL(reference), { method: 'POST' });
	if (!response.ok) throw await refusalError(response);
	return (await response.json()) as { inviteToken: string };
}

/**
 * Adds a Visit to this Engagement: for a named colleague (#268), and
 * optionally scheduled (#250). The caller reloads the list itself -- this
 * only reports whether the add succeeded.
 *
 * `staffId` undefined means "for me", which is what a Doula logging her
 * own Visit sends and what this route did before the field existed.
 * `JSON.stringify` drops an undefined value, so an omitted assignee
 * reaches the BFF as an absent key rather than as an explicit null -- the
 * two mean the same thing there, but the absent key is the one the
 * pre-#268 request already sent.
 *
 * Who may name somebody else is the BFF's rule, not this function's: it
 * sends what it is given and reports the refusal. See
 * `api/internal/visit/roles.go`.
 */
export async function createVisit(
	fetcher: Fetcher,
	reference: EngagementReference,
	scheduledAt?: string,
	staffId?: string,
	visitRequestId?: string
): Promise<string[]> {
	const response = await fetcher(
		...routeRequest(CREATE_VISIT, reference, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ scheduledAt, staffId, visitRequestId })
		})
	);
	if (!response.ok) throw await refusalError(response);
	// #2540: the Staff members the BFF queued an email to about the Visit.
	const created = await readRoute(CREATE_VISIT, response);
	return created.notifiedStaffIds;
}

/**
 * Reassigns visitId to staffId.
 */
export async function reassignVisit(
	fetcher: Fetcher,
	reference: EngagementReference,
	visitId: string,
	staffId: string
): Promise<string[]> {
	const response = await fetcher(
		...routeRequest(REASSIGN_VISIT, { ...reference, visitId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ staffId })
		})
	);
	if (!response.ok) throw await refusalError(response);
	// #2436: the Staff members the BFF queued an email to about the move.
	const reassigned = await readRoute(REASSIGN_VISIT, response);
	return reassigned.notifiedStaffIds;
}

/**
 * Sets, changes or clears visitId's own scheduled instant (#250) --
 * scheduledAt === undefined clears it, the same way an empty
 * `datetime-local` control reports itself.
 */
export async function scheduleVisit(
	fetcher: Fetcher,
	reference: EngagementReference,
	visitId: string,
	scheduledAt: string | undefined
): Promise<void> {
	const response = await fetcher(`${visitsURL(reference)}/${visitId}/schedule`, {
		method: 'PATCH',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ scheduledAt })
	});
	if (!response.ok) throw await refusalError(response);
}

/**
 * Sets or clears visitId's own notes (#251). An empty string clears them
 * to the empty state, distinct from a Visit that has never had notes
 * written -- there is no way to send this route back to "never written",
 * matching notes.go's own NotesRequest doc comment.
 */
export async function saveVisitNotes(
	fetcher: Fetcher,
	reference: EngagementReference,
	visitId: string,
	notes: string
): Promise<void> {
	const response = await fetcher(`${visitsURL(reference)}/${visitId}/notes`, {
		method: 'PATCH',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ notes })
	});
	if (!response.ok) throw await refusalError(response);
}

/**
 * Sets or clears visitId's start time and duration (#3472). A field left
 * out keeps the value it has; `null` clears it. Each is its own change, so
 * a write made with no signal merges with another Staff member's edit to
 * the other field (ADR-0059).
 */
export async function saveVisitTiming(
	fetcher: Fetcher,
	reference: EngagementReference,
	visitId: string,
	timing: { startedAt?: string; durationMinutes?: number; clear?: ('startedAt' | 'durationMinutes')[] }
): Promise<void> {
	const { clear = [], ...given } = timing;
	// eslint-disable-next-line unicorn/no-null -- the BFF clears a field on an explicit JSON null; an absent key keeps it
	const body = { ...given, ...Object.fromEntries(clear.map((field) => [field, null])) };
	const response = await fetcher(`${visitsURL(reference)}/${visitId}/timing`, {
		method: 'PATCH',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});
	if (!response.ok) throw await refusalError(response);
}

export const DURATION_MINUTES_ERROR = 'Enter the minutes as a whole number from 1 to 1440';

/** What a duration field holds as a number of minutes: nothing when empty,
 * `invalid` when it is not a whole number from 1 to 1440. */
export function parseDurationMinutes(text: string): { minutes?: number; invalid?: true } {
	const trimmed = text.trim();
	if (trimmed === '') return {};
	const minutes = /^\d+$/.test(trimmed) ? Number(trimmed) : 0;
	return minutes >= 1 && minutes <= 1440 ? { minutes } : { invalid: true };
}

/** The line a Staff screen shows under a Visit once its timing is recorded,
 * or nothing before then. */
export function visitTimingText(
	visit: Pick<Visit, 'startedAt' | 'durationMinutes'>,
	formatStart: (startedAt: string) => string
): string | undefined {
	const parts: string[] = [];
	if (visit.startedAt) parts.push(`Started ${formatStart(visit.startedAt)}`);
	if (visit.durationMinutes !== undefined) {
		parts.push(`${visit.durationMinutes} ${visit.durationMinutes === 1 ? 'minute' : 'minutes'}`);
	}
	return parts.length > 0 ? parts.join(', ') : undefined;
}

/**
 * Sends a Message, with or without an attachment -- the only two shapes
 * `MessageThread`'s composer can produce. Returns the created Message so
 * the caller can append it and fetch its attachment preview.
 */
export async function sendMessage<M>(
	fetcher: Fetcher,
	reference: EngagementReference,
	body: string,
	attachment: File | undefined,
	closesVisitRequestId?: string
): Promise<M> {
	let response: Response;
	if (attachment) {
		const form = new FormData();
		form.set('body', body);
		form.set('attachment', attachment);
		if (closesVisitRequestId) form.set('closesVisitRequestId', closesVisitRequestId);
		response = await fetcher(messagesURL(reference), { method: 'POST', body: form });
	} else {
		response = await fetcher(messagesURL(reference), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ body, closesVisitRequestId })
		});
	}
	// A RefusalError, so the BFF's `details` reach the compose form and
	// land against the field they name (#1952).
	if (!response.ok) throw await refusalError(response);
	return (await response.json()) as M;
}

/**
 * Downloads a Message's attachment as a Blob. The caller turns it into an
 * object URL and drives the browser's own download -- DOM work that has
 * no place in a module tested without one.
 */
export async function downloadAttachment(
	fetcher: Fetcher,
	reference: EngagementReference,
	messageId: string
): Promise<Blob> {
	const response = await fetcher(`${messagesURL(reference)}/${messageId}/attachment`);
	if (!response.ok) throw await refusalError(response);
	return response.blob();
}

/**
 * Object URLs for the image attachments in `items` that do not already
 * have one, keyed by message id.
 *
 * Returns them rather than mutating a caller's map, so a test can read the
 * answer without a component. The caller owns revoking them --
 * `URL.createObjectURL` allocates against the document, and only the
 * component knows when its own teardown has come.
 *
 * A fetch that refuses is skipped rather than throwing: an attachment that
 * will not load is a missing thumbnail, not a broken thread.
 */
export async function loadAttachmentPreviews(
	fetcher: Fetcher,
	reference: EngagementReference,
	items: readonly MessageReference[],
	alreadyLoaded: Readonly<Record<string, string>>
): Promise<Record<string, string>> {
	const wanted = items.filter(
		(message) =>
			message.attachmentContentType?.startsWith('image/') &&
			!Object.hasOwn(alreadyLoaded, message.messageId)
	);

	const loaded: Record<string, string> = {};
	await Promise.all(
		wanted.map(async (message) => {
			const response = await fetcher(`${messagesURL(reference)}/${message.messageId}/attachment`);
			if (!response.ok) return;
			loaded[message.messageId] = URL.createObjectURL(await response.blob());
		})
	);
	return loaded;
}

/**
 * Who has been offered this Engagement, or `undefined` when the caller may
 * not read that at all.
 *
 * A Doula may not read who else was offered her work, and that rule was
 * buried in a bare `catch {}` in the route: returning `undefined` rather
 * than throwing says "not for you" in the type, so the section is left out
 * rather than shown broken.
 *
 * The Doulas the section offers are no longer read here (#268). They come
 * from `staff.ts`'s `loadVisitAssigneesOrNone`, which the page fetches
 * once and hands to the Offers section and to the Visit pickers alike --
 * the same people, one request, and one place that decides what a refusal
 * means. That read moved from the Practice roster to the Engagement in
 * #911; the Offers section takes the identity half of each row, which is
 * unchanged, and ignores the per-Engagement marking the pickers need.
 *
 * `loadOffers` is injected rather than imported so this module does not
 * depend on `offer.ts` for one call -- and so a test can drive the refusal
 * without standing up that module too.
 */
export async function loadEngagementOffersOrNone(
	fetcher: Fetcher,
	reference: EngagementReference,
	loadOffers: (fetcher: Fetcher, practiceId: string, engagementId: string) => Promise<unknown[]>
): Promise<unknown[] | undefined> {
	try {
		return await loadOffers(fetcher, reference.practiceId, reference.engagementId);
	} catch {
		// Not permitted to read who was offered this work -- see above.
		return undefined;
	}
}
