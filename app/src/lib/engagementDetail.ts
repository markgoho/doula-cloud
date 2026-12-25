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

import { previewURLs, type Previews } from './attachmentPreviews.js';
import { isFromDevice } from './signalState.svelte.js';
import { noteListRead, unsentState } from './unsentWrites.svelte.js';
import type { EngagementAgreedFee, EngagementDetail, Visit as BffVisit, VisitListResponse, VisitOverlap, VisitCreateResponse, VisitValues, Message, MessageListResponse } from './bff.generated.js';
import type { Fetcher } from './fetcher.js';

import { RefusalError, refusalError, refusalOrConfirmable, type Refusal } from './formErrors.js';
import { formatCalendarDayThisYear } from './dates.js';
import { feePaidLine } from './doulaFee.js';
import { lengthWords } from './hours.js';
import { formatMoney } from './money.js';
import type { NonEmpty, ReadonlyNonEmpty } from './nonEmpty.js';
import { cursorBody, readRoute, readRouteAlso, routePath, routeRequest, type RouteParameters } from './bffRoute.js';

const CREATE_VISIT = 'POST /api/practices/{practiceId}/engagements/{engagementId}/visits' as const;
const CREATE_VISITS = 'POST /api/practices/{practiceId}/engagements/{engagementId}/visits/batch' as const;
const REASSIGN_VISIT = 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}' as const;
const LOAD_ENGAGEMENT = 'GET /api/practices/{practiceId}/engagements/{engagementId}' as const;
const CHANGE_KIND = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/kind' as const;
const CHANGE_DUE_DATE = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/due-date' as const;
const CHANGE_STATUS = 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/status' as const;
const LIST_VISITS ='GET /api/practices/{practiceId}/engagements/{engagementId}/visits' as const;
const LIST_VISITS_AFTER = 'POST /api/practices/{practiceId}/engagements/{engagementId}/visits/list' as const;
const SCHEDULE_VISIT = 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/schedule' as const;
const SAVE_VISIT_NOTES = 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/notes' as const;
const SAVE_VISIT_TYPE = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/type' as const;
const SAVE_VISIT_PLACE = 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/place' as const;
const SAVE_VISIT_TIMING = 'PATCH /api/practices/{practiceId}/engagements/{engagementId}/visits/{visitId}/timing' as const;
const MESSAGE_ATTACHMENT = 'GET /api/practices/{practiceId}/engagements/{engagementId}/messages/{messageId}/attachment' as const;
const LIST_MESSAGES = 'GET /api/practices/{practiceId}/engagements/{engagementId}/messages' as const;
const SEND_MESSAGE = 'POST /api/practices/{practiceId}/engagements/{engagementId}/messages' as const;
const SEND_PORTAL_INVITE = 'POST /api/practices/{practiceId}/engagements/{engagementId}/portal-invite' as const;
const RECORD_BIRTH_OUTCOME = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/birth-outcome' as const;
const ATTACH_SELF = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/me' as const;
const ATTACH_DOULA = 'PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}' as const;
const TAKE_OFF_DOULA = 'DELETE /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}' as const;

/** Which Engagement, at which Practice. Passed as one value because every
 * function here needs both and neither is ever meaningful alone. */
export interface EngagementReference {
	practiceId: string;
	engagementId: string;
}

export type EngagementSummary = EngagementDetail;

export type AgreedFee = EngagementAgreedFee;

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
export function yourFeeRows(fee: AgreedFee, timeZone: string): FeeRow[] {
	return [
		{ label: 'Your fee', value: yourFeeValue(fee), note: `You accepted the Offer on ${formatCalendarDayThisYear(fee.acceptedOn, timeZone)}.` },
		{ label: 'Paid', value: fee.paid ? feePaidLine(fee.paid, formatCalendarDayThisYear(fee.paid.paidOn, timeZone)) : 'Not paid yet' },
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
export function birthOutcomeWords(outcome: string, counts: BabyCounts = {}): string {
	return outcome === 'unknown' ? 'Not known how the pregnancy ended.' : birthOutcomeLabel(outcome, counts);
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

async function changeWhoIsOn(
	fetcher: Fetcher,
	route: typeof ATTACH_SELF | typeof ATTACH_DOULA | typeof TAKE_OFF_DOULA,
	parameters: RouteParameters<typeof ATTACH_SELF | typeof ATTACH_DOULA | typeof TAKE_OFF_DOULA>,
	query?: URLSearchParams
): Promise<WhoIsOn> {
	const response = await fetcher(...routeRequest(route, parameters, undefined, query));
	if (!response.ok) throw await refusalError(response);
	const { doulas, canAttachSelf } = await readRoute(route, response);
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
	return changeWhoIsOn(fetcher, ATTACH_SELF, reference);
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
	staffId: string,
	{ isForOnCall = false } = {}
): Promise<WhoIsOn> {
	const query = isForOnCall ? new URLSearchParams({ onCall: 'true' }) : undefined;
	return changeWhoIsOn(fetcher, ATTACH_DOULA, { ...reference, staffId }, query);
}

/** Takes a Doula off an Engagement (#2596). An Owner or an Admin only; the
 * BFF refuses anyone else whatever this page drew. */
export async function takeOffDoula(
	fetcher: Fetcher,
	reference: EngagementReference,
	staffId: string
): Promise<WhoIsOn> {
	return changeWhoIsOn(fetcher, TAKE_OFF_DOULA, { ...reference, staffId });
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
		title: `Remove ${doula.name} from this care?`,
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
	return `${doula.name} is removed from this care.${isSelf ? '' : ` We emailed ${doula.name} to say so.`}${left}`;
}

/** What the hub says to "End care" while no birth outcome is
 * recorded (#2199): ADR-0015 completes no Engagement without one, and
 * 'unknown' is an outcome too. The same words as the BFF's own refusal
 * (engagement.MsgBirthOutcomeFirst), which a stale page still meets. */
export const OUTCOME_BEFORE_COMPLETION =
	'Record what happened to the pregnancy first. If the Practice never learned, that is an answer too.';

/** ADR-0015's six named reasons a completed Engagement may carry, in the
 * order the hub's radio group offers them. */
export const endingReasons: NonEmpty<{ value: string; label: string }> = [
	{ value: 'care_complete', label: 'The care finished as agreed' },
	{ value: 'client_withdrew', label: 'The Client chose to stop' },
	{ value: 'practice_ended', label: 'The Practice ended it' },
	{ value: 'transferred', label: 'The Client moved to another provider' },
	{ value: 'no_response', label: 'The Client stopped answering' },
	{ value: 'entered_in_error', label: 'Added by mistake' }
];

export type Visit = BffVisit;

/** What Staff screens say beside a booked Visit whose Doula was taken off
 * its Engagement (#2596). */
export const NO_LONGER_ON_THIS_ENGAGEMENT = 'Removed';

/**
What the Schedule says of a booked Visit whose Doula was removed: the name its filter has.
*/
export const NEEDS_A_DOULA = 'Needs a Doula';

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

export type VisitPlace = NonNullable<Visit['place']>;

const VISIT_PLACE_LABELS: Record<VisitPlace, string> = {
	home: "The Client's home",
	office: 'An office',
	hospital: 'A hospital, with the Client admitted',
	hospital_not_admitted: 'A hospital, with the Client not admitted',
	birth_center: 'A birth center',
	elsewhere: 'Somewhere else',
	video_home: 'Video, with the Client at home',
	video_away: 'Video, with the Client away from home',
	phone_home: 'Phone, with the Client at home',
	phone_away: 'Phone, with the Client away from home'
};

export const visitPlaces = (Object.keys(VISIT_PLACE_LABELS) as VisitPlace[]).map((value) => ({ value, label: VISIT_PLACE_LABELS[value] }));

export function visitPlaceLabel(place: string): string {
	return visitPlaces.find((known) => known.value === place)?.label ?? place;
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
	const response = await fetcher(
		...routeRequest(CHANGE_KIND, reference, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ kind })
		})
	);
	if (!response.ok) throw await refusalError(response);
	return readRoute(CHANGE_KIND, response);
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
	dueDate: string,
	shouldOverride = false
): Promise<{ dueDate: string }> {
	const response = await fetcher(
		...routeRequest(CHANGE_DUE_DATE, reference, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ dueDate, ...(shouldOverride && { override: true }) })
		})
	);
	if (!response.ok) throw await refusalError(response);
	const body = await readRoute(CHANGE_DUE_DATE, response);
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
	const response = await fetcher(routePath(LOAD_ENGAGEMENT, reference));
	if (!response.ok) throw await refusalError(response);
	return readRoute(LOAD_ENGAGEMENT, response);
}

/** A page of Visits (#2755). `upcoming` is every Visit still to come and
 * every unscheduled one, soonest first and unscheduled last, on the first
 * page and empty after it; `earlier` is the Earlier run, Visits before now
 * newest day first, paged by the cursor. The first page also names the Visit
 * that is next and the one that was last (#2991), over every Visit.
 *
 * `items` is the Earlier run as the BFF sends it, and `earlier` is the same run. */
export type VisitsPage = VisitListResponse & { earlier: Visit[] };

/**
 * One page of Visits from the BFF (#446, #2755): the Earlier run by the day
 * of the Visit, and on the first page the upcoming ones besides. A cursor
 * holds the day of a Visit, so it goes in the body of a POST and not in a
 * URL (#4011).
 *
 * Throws on a refusal so `PaginatedList` can catch it -- the shape all six
 * paging lists use.
 */
export async function loadVisitsPage(
	fetcher: Fetcher,
	reference: EngagementReference,
	cursor: string
): Promise<VisitsPage> {
	const sentBefore = unsentState.sent;
	const response = await fetcher(
		...(cursor ? routeRequest(LIST_VISITS_AFTER, reference, cursorBody(cursor)) : routeRequest(LIST_VISITS, reference))
	);
	if (!response.ok) throw await refusalError(response);
	const wire = await readRoute(cursor ? LIST_VISITS_AFTER : LIST_VISITS, response);
	if (!cursor && !isFromDevice(response)) noteListRead(reference.engagementId, 'visits', sentBefore);
	return { ...wire, earlier: wire.items };
}

/**
`isFromDevice` where the service gave no answer and the device's copy is this page.
*/
export type MessagesPage = MessageListResponse & { isFromDevice?: boolean };

/**
 * One page of Messages, reversed.
 *
 * The BFF answers newest-first, like every other cursor list, but a
 * Message thread reads oldest-at-the-top -- so this is the one list on the
 * page whose paging is a prepend rather than an append, which is why it
 * does not use `PaginatedList`. The reversal lived inline in the route as
 * a bare `.toReversed()`, where nothing said why.
 */
export async function loadMessagesPage(
	fetcher: Fetcher,
	reference: EngagementReference,
	cursor: string
): Promise<MessagesPage> {
	const sentBefore = unsentState.sent;
	const query = cursor ? new URLSearchParams({ cursor }) : undefined;
	const response = await fetcher(routePath(LIST_MESSAGES, reference, query));
	if (!response.ok) throw await refusalError(response);
	const page = await readRoute(LIST_MESSAGES, response);
	if (!cursor && !isFromDevice(response)) noteListRead(reference.engagementId, 'messages', sentBefore);
	return { ...page, items: page.items.toReversed(), ...(isFromDevice(response) && { isFromDevice: true }) };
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
	const response = await fetcher(
		...routeRequest(CHANGE_STATUS, reference, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ status, endingReason, endingNote })
		})
	);
	if (!response.ok) throw await refusalError(response);
	return readRoute(CHANGE_STATUS, response);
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
		label: 'A baby was born alive',
		description: 'Also the answer if only some of the babies were, or if a baby died later.'
	},
	{
		value: 'loss',
		label: 'The pregnancy ended without a living baby',
		description: 'Care after a loss carries on here.'
	},
	{
		value: 'unknown',
		label: 'Not known how the pregnancy ended',
		description: 'For a Client who left before the end. No date is recorded with this answer.'
	}
];

/**
How many babies a recorded birth had (#4255). Neither is there for one baby, and `babiesBornAlive` only where some babies were born alive and some were not.
*/
export type BabyCounts = Pick<EngagementSummary, 'babies' | 'babiesBornAlive'>;

/**
The short words for a birth where some babies were born alive and some were not, for a line a Doula reads before a Visit. Undefined for any other birth.
*/
export function someBornAlive({ babies, babiesBornAlive }: BabyCounts): string | undefined {
	return babies === undefined || babiesBornAlive === undefined ? undefined : `${babiesBornAlive} of ${babies} babies born alive`;
}

function liveBirthLabel({ babies = 1, babiesBornAlive }: BabyCounts): string {
	if (babies === 1) return 'The baby was born alive';
	if (babiesBornAlive === undefined) return babies === 2 ? 'Both babies were born alive' : `All ${babies} babies were born alive`;
	if (babies === 2) return 'One baby was born alive and one was not';
	return `${babiesBornAlive} of ${babies} babies ${babiesBornAlive === 1 ? 'was' : 'were'} born alive`;
}

/** The recorded outcome in the reader's words, or the stored value if
 * this build has not labeled it -- lenient for the reason `roleLabel` in
 * `roles.ts` gives. */
export function birthOutcomeLabel(outcome: string, counts: BabyCounts = {}): string {
	if (outcome === 'live_birth') return liveBirthLabel(counts);
	return BIRTH_OUTCOMES.find((option) => option.value === outcome)?.label ?? outcome;
}

/**
 * The facts the birth-outcome endpoint writes and answers with, and
 * who recorded them.
 */
export type BirthOutcomeFacts = Pick<
	EngagementSummary,
	'birthOutcome' | 'pregnancyEndedOn' | 'babies' | 'babiesBornAlive' | 'birthOutcomeRecordedBy' | 'birthOutcomeRecordedAt'
>;

/**
 * What a recorded outcome did to this Engagement, each line true for the
 * answer given. A postpartum Engagement has no on call days, Birth Plan or
 * due date, so only a live birth's line applies to it. The Birth Plan closes to
 * the Client wherever a baby was not born alive (engagement.OffersBirthPlan).
 */
export function birthOutcomeEffects(outcome: string, kind: string, counts: BabyCounts = {}): string[] {
	const effects: string[] = [];
	if (kind === 'birth') {
		effects.push(
			outcome === 'unknown' ? 'On call stays as it was until care ends.' : 'On call has ended.',
			outcome === 'live_birth' && counts.babiesBornAlive === undefined
				? 'A new Birth Plan is no longer offered.'
				: 'The Birth Plan is closed to the Client, and a new one is no longer offered.',
			'The due date and weeks along are no longer shown.'
		);
	}
	if (outcome === 'live_birth') effects.push(`The record shows the day the ${counts.babies === undefined ? '' : 'last '}baby was born.`);
	return effects;
}

/** What is sent. `birthOutcome: null` clears a recorded pair, which the
 * BFF takes only as a correction; `correction` is the caller's explicit
 * acknowledgment that a frozen pair is being rewritten. */
export interface BirthOutcomeRequest {
	birthOutcome: string | null;
	pregnancyEndedOn?: string;
	/**
	Sent for more than one baby. `babiesBornAlive` goes with it on a live birth.
	*/
	babies?: number;
	babiesBornAlive?: number;
	correction?: boolean;
}

/**
 * What a birth-outcome write turned out to be: recorded, a refusal to
 * fix, or `BIRTH_OUTCOME_FROZEN` -- the press-through an Owner confirms.
 */
export type BirthOutcomeResult = Refusal | { kind: 'recorded'; facts: BirthOutcomeFacts };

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
	const response = await fetcher(
		...routeRequest(RECORD_BIRTH_OUTCOME, reference, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(request)
		})
	);
	if (!response.ok) {
		return refusalOrConfirmable(response, fieldIds, 'BIRTH_OUTCOME_FROZEN');
	}
	const body = await readRoute(RECORD_BIRTH_OUTCOME, response);
	return {
		kind: 'recorded',
		facts: {
			birthOutcome: body.birthOutcome,
			pregnancyEndedOn: body.pregnancyEndedOn,
			babies: body.babies,
			babiesBornAlive: body.babiesBornAlive,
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
	const response = await fetcher(...routeRequest(SEND_PORTAL_INVITE, reference));
	if (!response.ok) throw await refusalError(response);
	const { inviteToken } = await readRoute(SEND_PORTAL_INVITE, response);
	return { inviteToken };
}

/**
 * What the screen showed when a change to a Visit was made. The BFF reads it only
 * for a change that was held on a device (ADR-0059), and answers a field somebody
 * else has changed since with what it holds now.
 */
export type VisitWas = VisitValues;

export interface VisitPlan {
	scheduledAt?: string;
	scheduledEndAt?: string;
	/**
	Saves over the BFF's warning that the Doula has another Visit then.
	*/
	allowOverlap?: true;
}

/**
 * The BFF's warning, before anything is saved, that a Doula would have two
 * Visits at once (#3935). The same write with `allowOverlap` goes through.
 */
export class VisitOverlapError extends RefusalError {
	readonly overlaps: readonly VisitOverlap[];

	constructor(message: string, overlaps: readonly VisitOverlap[]) {
		super(message, undefined, 409);
		this.name = 'VisitOverlapError';
		this.overlaps = overlaps;
	}
}

async function visitWriteRefusal(
	route: typeof CREATE_VISIT | typeof CREATE_VISITS | typeof REASSIGN_VISIT | typeof SCHEDULE_VISIT,
	response: Response
): Promise<RefusalError> {
	if (response.status !== 409) return refusalError(response);
	const body = await readRouteAlso(route, response);
	return 'overlaps' in body && body.overlaps ? new VisitOverlapError(body.message, body.overlaps) : new RefusalError(body.message, body.details, 409, body.code);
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
	visit: VisitPlan & { staffId?: string; visitRequestId?: string } = {}
): Promise<VisitCreateResponse> {
	const response = await fetcher(
		...routeRequest(CREATE_VISIT, reference, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(visit)
		})
	);
	if (!response.ok) throw await visitWriteRefusal(CREATE_VISIT, response);
	// #2540: `notifiedStaffIds` is who the BFF queued an email to about it.
	return readRoute(CREATE_VISIT, response);
}

/**
Who a write about a Visit emailed: Staff by id, and whether the Client.
*/
export interface Told {
	emailed: string[];
	isClientEmailed: boolean;
}

/**
 * The sentence after what was saved that says who was emailed, or nothing
 * (#2436): never that anyone knows, since an email can go unread.
 */
export function toldWords(doulas: readonly string[], isClientEmailed: boolean): string {
	const names = isClientEmailed ? [...doulas, 'the Client'] : doulas;
	return names.length > 0 ? ` We emailed ${new Intl.ListFormat('en-US').format(names)} to say so.` : '';
}

/**
 * Adds several Visits to this Engagement at once (#3936), all or none, and
 * answers with who was emailed. A `VisitOverlapError` names each by its place
 * in `visits`.
 */
export async function createVisits(
	fetcher: Fetcher,
	reference: EngagementReference,
	request: { visits: { scheduledAt: string; scheduledEndAt?: string; staffId?: string }[]; allowOverlap?: true }
): Promise<Told> {
	const response = await fetcher(
		...routeRequest(CREATE_VISITS, reference, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) })
	);
	if (!response.ok) throw await visitWriteRefusal(CREATE_VISITS, response);
	const { notifiedStaffIds, clientEmailed } = await readRoute(CREATE_VISITS, response);
	return { emailed: notifiedStaffIds, isClientEmailed: clientEmailed };
}

/**
 * Reassigns visitId to another Doula.
 */
export async function reassignVisit(
	fetcher: Fetcher,
	reference: EngagementReference,
	visitId: string,
	to: { staffId: string; allowOverlap?: true }
): Promise<string[]> {
	const response = await fetcher(
		...routeRequest(REASSIGN_VISIT, { ...reference, visitId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(to)
		})
	);
	if (!response.ok) throw await visitWriteRefusal(REASSIGN_VISIT, response);
	// #2436: the Staff members the BFF queued an email to about the move.
	const reassigned = await readRoute(REASSIGN_VISIT, response);
	return reassigned.notifiedStaffIds;
}

/**
 * Sets, changes or clears visitId's own plan (#250, #3935). The plan is sent
 * whole: a `scheduledAt` or a `scheduledEndAt` left out is cleared. Answers
 * with whether the Client was emailed.
 */
export async function scheduleVisit(
	fetcher: Fetcher,
	reference: EngagementReference,
	visitId: string,
	plan: VisitPlan,
	was: VisitWas = {}
): Promise<{ clientEmailed: boolean }> {
	const response = await fetcher(
		...routeRequest(SCHEDULE_VISIT, { ...reference, visitId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ ...plan, was })
		})
	);
	if (!response.ok) throw await visitWriteRefusal(SCHEDULE_VISIT, response);
	return readRoute(SCHEDULE_VISIT, response);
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
	notes: string,
	was: VisitWas = {}
): Promise<void> {
	const response = await fetcher(
		...routeRequest(SAVE_VISIT_NOTES, { ...reference, visitId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ notes, was })
		})
	);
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
	timing: { startedAt?: string; durationMinutes?: number; clear?: ('startedAt' | 'durationMinutes')[] },
	was: VisitWas = {}
): Promise<void> {
	const { clear = [], ...given } = timing;
	// eslint-disable-next-line unicorn/no-null -- the BFF clears a field on an explicit JSON null; an absent key keeps it
	const body = { ...given, ...Object.fromEntries(clear.map((field) => [field, null])), was };
	const response = await fetcher(
		...routeRequest(SAVE_VISIT_TIMING, { ...reference, visitId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		})
	);
	if (!response.ok) throw await refusalError(response);
}

export async function saveVisitPlace(
	fetcher: Fetcher,
	reference: EngagementReference,
	visitId: string,
	place: VisitPlace,
	was: VisitWas = {}
): Promise<void> {
	const response = await fetcher(
		...routeRequest(SAVE_VISIT_PLACE, { ...reference, visitId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ place, was })
		})
	);
	if (!response.ok) throw await refusalError(response);
}

export async function saveVisitType(
	fetcher: Fetcher,
	reference: EngagementReference,
	visitId: string,
	type: Visit['type'],
	was: VisitWas = {}
): Promise<void> {
	const response = await fetcher(
		...routeRequest(SAVE_VISIT_TYPE, { ...reference, visitId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ type, was })
		})
	);
	if (!response.ok) throw await refusalError(response);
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
		parts.push(lengthWords(visit.durationMinutes));
	}
	return parts.length > 0 ? parts.join(', ') : undefined;
}

/**
 * Sends a Message, with or without an attachment -- the only two shapes
 * `MessageThread`'s composer can produce. Returns the created Message so
 * the caller can append it and fetch its attachment preview.
 */
export async function sendMessage(
	fetcher: Fetcher,
	reference: EngagementReference,
	body: string,
	attachment: File | undefined,
	closesVisitRequestId?: string
): Promise<Message> {
	let init: RequestInit;
	if (attachment) {
		const form = new FormData();
		form.set('body', body);
		form.set('attachment', attachment);
		if (closesVisitRequestId) form.set('closesVisitRequestId', closesVisitRequestId);
		init = { body: form };
	} else {
		init = {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ body, closesVisitRequestId })
		};
	}
	const response = await fetcher(...routeRequest(SEND_MESSAGE, reference, init));
	// A RefusalError, so the BFF's `details` reach the compose form and
	// land against the field they name (#1952).
	if (!response.ok) throw await refusalError(response);
	return readRoute(SEND_MESSAGE, response);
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
	const response = await fetcher(routePath(MESSAGE_ATTACHMENT, { ...reference, messageId }));
	if (!response.ok) throw await refusalError(response);
	return response.blob();
}

/**
 * The thread's image attachments as object URLs (`previewURLs`).
 */
export function loadAttachmentPreviews(
	fetcher: Fetcher,
	reference: EngagementReference,
	items: readonly MessageReference[],
	alreadyLoaded: Readonly<Record<string, string>>
): Promise<Previews> {
	return previewURLs(
		(messageId) => fetcher(routePath(MESSAGE_ATTACHMENT, { ...reference, messageId })),
		items,
		alreadyLoaded
	);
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
export async function loadEngagementOffersOrNone<T>(
	fetcher: Fetcher,
	reference: EngagementReference,
	loadOffers: (fetcher: Fetcher, practiceId: string, engagementId: string) => Promise<T>
): Promise<T | undefined> {
	try {
		return await loadOffers(fetcher, reference.practiceId, reference.engagementId);
	} catch {
		// Not permitted to read who was offered this work -- see above.
		return undefined;
	}
}
