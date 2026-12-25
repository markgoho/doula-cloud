/**
 * A Practice's Staff roster: its Members, its pending Invitations, and
 * one Member's work-state history. This module holds the load/save
 * orchestration for the Staff screen (`practices/[practiceId]/staff`),
 * decoupled from SvelteKit and the DOM so it can be unit-tested
 * directly -- mirrors client.ts.
 */

import type { Fetcher } from './fetcher.js';
import type { PersonHue } from './personHue.js';
import { apiErrorMessage } from './apiErrorMessage.js';
import { formatCalendarDayThisYear } from './dates.js';
import { isRoleRefusal } from './errorPage.js';
import { refusalError, RefusalError } from './formErrors.js';
import type { LabeledValue } from './roles.js';
import { soleOf } from './nonEmpty.js';
import { membershipRefusal } from './openOffers.js';
import type { VisitAssignee as VisitAssigneeRow, VisitNameableReason, StaffauthStaffSummary, StaffauthInvitationSummary, StaffauthMembershipChange, StaffauthMembershipHistory, StaffauthRoster, StaffauthWorkStateChange, StaffauthWorkStateHistory } from './bff.generated.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';
import type { BffRoutes } from './bff.generated.js';

const ASSIGNEES = 'GET /api/practices/{practiceId}/engagements/{engagementId}/visit-assignees' as const;

/** One row of the Members table -- mirrors the Go BFF's staff roster
 * response (api/internal/staffauth). */
export type StaffSummary = StaffauthStaffSummary;

/**
One row of the Pending invitations table.
*/
export type InvitationSummary = StaffauthInvitationSummary;

/** The whole roster the endpoint answers on every page: the bounded
 * Members list in full, plus one page of Invitations (#446) -- only the
 * Invitations half grows, so it carries the cursor. */
export type Roster = StaffauthRoster;

const ROSTER = 'GET /api/practices/{practiceId}/staff' as const;
const CHANGE_MEMBERSHIP = 'PATCH /api/practices/{practiceId}/staff/{staffId}/membership' as const;
const CHANGE_COLOR = 'PUT /api/practices/{practiceId}/staff/{staffId}/color' as const;
const REMOVE_MEMBER = 'DELETE /api/practices/{practiceId}/staff/{staffId}/membership' as const;
const CHANGE_INVITATION = 'PATCH /api/practices/{practiceId}/staff/invitations/{invitationId}/membership' as const;
const REVOKE_INVITATION = 'POST /api/practices/{practiceId}/staff/invitations/{invitationId}/revoke' as const;
const END_SESSIONS = 'DELETE /api/practices/{practiceId}/staff/{staffId}/sessions' as const;

function cursorQuery(cursor: string): URLSearchParams | undefined {
	return cursor ? new URLSearchParams({ cursor }) : undefined;
}

/** Loads the roster: every Member, and one page of pending Invitations.
 * `cursor` is the empty string for the first page, matching
 * `PaginatedList`'s own convention. Throws with the response body text on
 * a non-2xx response, as a `RefusalError` carrying the status and code so
 * a caller can tell a refusal apart from a failure -- see
 * `loadVisitAssigneesOrNone`. */
export async function loadStaff(
	fetcher: Fetcher,
	practiceId: string,
	cursor = ''
): Promise<Roster> {
	const response = await fetcher(routePath(ROSTER, { practiceId }, cursorQuery(cursor)));
	if (!response.ok) {
		throw await refusalError(response);
	}
	return readRoute(ROSTER, response);
}

/** One entry of a Member's "Works from" history (#459): a first
 * assertion (no `previousWorkState`, migration 00043 leaves it NULL) or a
 * move from one state to another. */
export type WorkStateChange = StaffauthWorkStateChange;

/** One page of a Member's work-state history, plus the date her
 * Membership began -- the line #459's screen needs to mark an assertion
 * made before she joined this Practice. */
export type WorkStateHistory = StaffauthWorkStateHistory;

/**
 * One page of one Member's history of some kind, from the endpoint
 * `route` names under her own roster path.
 *
 * The two histories a roster row carries -- work state (#459) and
 * Membership (#872) -- differ in nothing but that route and the shape
 * they answer with, so they read through one function rather than two
 * that would drift. Both are fetched only when a disclosure is opened,
 * never with the roster, which would otherwise grow with every
 * correction and every role change anybody has ever made.
 *
 * `cursor` is the empty string for the first page. Throws with the
 * response body text on a non-2xx response.
 */
type HistoryRoute =
	| 'GET /api/practices/{practiceId}/staff/{staffId}/work-state-history'
	| 'GET /api/practices/{practiceId}/staff/{staffId}/membership-history';

async function loadHistoryPage<R extends HistoryRoute>(
	fetcher: Fetcher,
	practiceId: string,
	staffId: string,
	route: R,
	cursor: string
): Promise<BffRoutes[R]> {
	const response = await fetcher(routePath<HistoryRoute>(route, { practiceId, staffId }, cursorQuery(cursor)));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(route, response);
}

/**
 * Loads one page of a Member's work-state history (#459).
 */
export function loadWorkStateHistory(
	fetcher: Fetcher,
	practiceId: string,
	staffId: string,
	cursor = ''
): Promise<WorkStateHistory> {
	return loadHistoryPage(fetcher, practiceId, staffId, 'GET /api/practices/{practiceId}/staff/{staffId}/work-state-history', cursor);
}

/** One entry of a Member's Membership history (#872): what happened to
 * her standing at this Practice, who did it, and when.
 *
 * The values are the stored ones (`owner`, `contractor`), never display
 * words -- `roles.ts` is the one place either is given the word a person
 * reads (#262), and the BFF deliberately does not hold a second copy of
 * that map.
 *
 * Every before/after field is optional, and an absent one means the fact
 * did not move on this entry rather than that it became blank: a
 * `joined` entry carries `roles`/`employmentType` with no previous, a
 * `removed` entry carries only the previous, a `roles_changed` carries
 * neither employment field, and `sessions_ended` (#473) carries none of
 * the four -- it names something done to the Membership rather than a
 * change to what it is. */
export type MembershipChange = StaffauthMembershipChange;

/** One page of a Member's Membership history. Unlike the work-state
 * history it needs no `memberSince`: every entry is recorded against
 * this Practice, so none of them was made anywhere else. */
export type MembershipHistory = StaffauthMembershipHistory;

/**
 * Loads one page of a Member's Membership history (#872).
 */
export function loadMembershipHistory(
	fetcher: Fetcher,
	practiceId: string,
	staffId: string,
	cursor = ''
): Promise<MembershipHistory> {
	return loadHistoryPage(fetcher, practiceId, staffId, 'GET /api/practices/{practiceId}/staff/{staffId}/membership-history', cursor);
}

/** Saves a Membership's roles and employment type together, one change
 * (RA-G2, #261). Throws with the response body text on a non-2xx
 * response -- including the "A Practice has to keep at least one Owner"
 * refusal, which the caller shows as-is. */
export async function updateMembership(
	fetcher: Fetcher,
	practiceId: string,
	staffId: string,
	roles: string[],
	employmentType: 'employee' | 'contractor'
): Promise<void> {
	const response = await fetcher(
		...routeRequest(
			CHANGE_MEMBERSHIP,
			{ practiceId, staffId },
			{ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roles, employmentType }) }
		)
	);
	if (!response.ok) {
		throw await membershipRefusal(CHANGE_MEMBERSHIP, response);
	}
}

/**
 * Saves the color a Doula is drawn in at this Practice (#4589). No color puts
 * it back to automatic. Throws with the refusal on a non-2xx response.
 */
export async function updateColor(fetcher: Fetcher, practiceId: string, staffId: string, color: PersonHue | undefined): Promise<void> {
	const response = await fetcher(
		...routeRequest(
			CHANGE_COLOR,
			{ practiceId, staffId },
			{ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ color: color ?? '' }) }
		)
	);
	if (!response.ok) throw await refusalError(response);
}

/** Ends a Membership: her reach over this Practice stops, her Staff
 * account and everything she did while she was here stay (#291). Sends
 * `X-Confirmed` because removal is one of the confirmed-destructive
 * actions this screen already gates behind a `ConfirmDialog`. Throws with
 * the response body text on a non-2xx response. */
export async function removeMember(
	fetcher: Fetcher,
	practiceId: string,
	staffId: string
): Promise<void> {
	const response = await fetcher(...routeRequest(REMOVE_MEMBER, { practiceId, staffId }, { headers: { 'X-Confirmed': 'true' } }));
	if (!response.ok) {
		throw await membershipRefusal(REMOVE_MEMBER, response);
	}
}

/**
 * One pending Invitation, found in the roster: no endpoint answers for one,
 * and a Practice's pending Invitations almost always fit the first page.
 * Throws when none of the pages holds it.
 */
export async function loadInvitation(
	fetcher: Fetcher,
	practiceId: string,
	invitationId: string
): Promise<InvitationSummary> {
	let cursor: string | undefined = '';
	while (cursor !== undefined) {
		const { invitations }: Roster = await loadStaff(fetcher, practiceId, cursor);
		const invitation = invitations.items.find((entry) => entry.invitationId === invitationId);
		if (invitation) return invitation;
		cursor = invitations.nextCursor;
	}
	throw new Error("This invitation has been accepted or revoked, so you can't change it.");
}

/**
 * Saves the roles and employment type a pending Invitation offers. Throws
 * with the response body text on a non-2xx response, including the refusal
 * that says the Invitation was accepted, revoked or has expired.
 */
export async function updateInvitation(
	fetcher: Fetcher,
	practiceId: string,
	invitationId: string,
	roles: string[],
	employmentType: 'employee' | 'contractor'
): Promise<void> {
	const response = await fetcher(
		...routeRequest(
			CHANGE_INVITATION,
			{ practiceId, invitationId },
			{ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roles, employmentType }) }
		)
	);
	if (!response.ok) {
		throw await membershipRefusal(CHANGE_INVITATION, response);
	}
}

/** Revokes a pending Invitation so it no longer works. Throws with the
 * response body text on a non-2xx response. */
export async function revokeInvitation(
	fetcher: Fetcher,
	practiceId: string,
	invitationId: string
): Promise<void> {
	const response = await fetcher(
		...routeRequest(REVOKE_INVITATION, { practiceId, invitationId }, { headers: { 'X-Confirmed': 'true' } })
	);
	if (!response.ok) {
		throw await membershipRefusal(REVOKE_INVITATION, response);
	}
}

/** Ends every session a Staff member holds, on every device, at once --
 * not the same thing as sign-out, which only ends the browser making the
 * request (#154). Throws with the response body text on a non-2xx
 * response. */
export async function endSessions(
	fetcher: Fetcher,
	practiceId: string,
	staffId: string
): Promise<void> {
	const response = await fetcher(...routeRequest(END_SESSIONS, { practiceId, staffId }, { headers: { 'X-Confirmed': 'true' } }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
}

/**
 * A Staff member a Visit can be assigned to: who she is, what she is
 * called, and what she is to the business.
 *
 * Narrower than `StaffSummary` on purpose -- three screens pick a person
 * off the roster (the Practice-wide schedule's filter, the Offers section,
 * and the Engagement page's Visit pickers), and none of them has any use
 * for her sign-in address or her work state.
 */
export interface Doula {
	staffId: string;
	name: string;
	employmentType: string;
}

/**
The roster's holders of the doula role, for a caller that read the roster itself.
*/
export function doulasOf(roster: Roster): Doula[] {
	return roster.members
		.filter((member) => member.roles.includes('doula'))
		.map(({ staffId, name, employmentType }) => ({ staffId, name, employmentType }));
}

/** Whether a thrown roster error is the BFF saying "not yours" rather than
 * something having gone wrong. Anything that is not a `RefusalError`, such
 * as a dropped connection's `TypeError`, is a failure. */
function isRosterRefusal(error: unknown): boolean {
	return error instanceof RefusalError && (error.status === 401 || isRoleRefusal(error));
}

/**
 * What a *particular* Visit picker knows on top of the roster (#909).
 *
 * Both Visit pickers on the Engagement page are built from one roster
 * read, and each narrows it differently: the create picker knows who the
 * caller is, the reassign picker also knows who already holds the Visit.
 * Carrying those as an options bag rather than as two functions is what
 * keeps the two pickers from drifting apart -- and what leaves room for
 * a further axis without changing either call site's shape.
 *
 * Every field is optional, so the Practice-wide schedule's Doula filter
 * -- which is a filter, not a question about a Visit -- keeps calling
 * `doulaOptions(doulas)` with nothing at all.
 */
export interface DoulaPickerContext {
	/** The signed-in Staff member's own id, off
	 * `page.data.session.staffId`. Her entry is moved to the front and
	 * marked as hers; absent, or absent from the roster, and nothing is
	 * marked. */
	callerStaffId?: string;
	/** For a reassign picker only: the Staff member this Visit is already
	 * assigned to, who is left out. Reassigning a Visit to the person who
	 * already holds it is a no-op that still writes an activity entry for
	 * a move that did not happen. */
	currentAssigneeStaffId?: string;
}

/** The marker on the caller's own option, so a standing preselected
 * answer reads as an answer rather than as an arbitrary first name. */
const SELF_SUFFIX = ' (you)';

/** The same people as `Select` options -- the staff id stored, the name
 * shown. Two Doulas at one agency can share a name, so the option is
 * always keyed on her id and never on the word (see `Select`'s own
 * `LabeledValue` comment).
 *
 * `context` narrows and orders the list for one Visit picker (#909).
 * Exclusions run first and marking runs second, deliberately: a caller
 * who has been filtered out is not a caller this picker can offer, so
 * she must not be marked or hoisted either. That order is also what lets
 * a further exclusion compose with this one rather than fight it. */
export async function loadDoulaRoster(fetcher: Fetcher, practiceId: string): Promise<LabeledValue[]> {
	try {
		const response = await fetcher(...routeRequest(ROSTER, { practiceId }));
		if (!response.ok) return [];
		return doulaOptions(doulasOf(await readRoute(ROSTER, response)));
	} catch {
		return [];
	}
}

export function doulaOptions(
	doulas: readonly Doula[],
	context: DoulaPickerContext = {}
): LabeledValue[] {
	const offered = doulas.filter((doula) => doula.staffId !== context.currentAssigneeStaffId);
	const isCaller = (doula: Doula) => doula.staffId === context.callerStaffId;
	const ordered = [
		...offered.filter((doula) => isCaller(doula)),
		...offered.filter((doula) => !isCaller(doula))
	];
	return ordered.map((doula) => ({
		value: doula.staffId,
		label: isCaller(doula) ? `${doula.name}${SELF_SUFFIX}` : doula.name
	}));
}

/**
 * A Doula, plus whether she can be named on a Visit at *one* Engagement
 * -- mirrors `visit.Assignee` (api/internal/visit/nameable.go).
 *
 * `Doula` alone is a Practice-wide fact and so cannot answer the
 * question the Visit pickers actually ask (#911): the write applies a
 * second, Engagement-scoped rule, and a picker drawn off the roster
 * offered names the BFF would refuse. `reason` is the BFF's own stable
 * token, never a sentence -- the wording below is this module's, so it
 * can change without the contract changing.
 */
export type VisitAssignee = VisitAssigneeRow;

/** The BFF's tokens for why a contractor on the roster cannot be named on
 * this Engagement: no Offer accepted here, removed from the work, or on it
 * until it ended another way (#4524). */
export const CONTRACTOR_WITHOUT_ACCEPTED_OFFER = 'contractor_without_accepted_offer' satisfies VisitNameableReason;
const CONTRACTOR_REMOVED = 'contractor_removed' satisfies VisitNameableReason;
const CONTRACTOR_WORK_ENDED = 'contractor_work_ended' satisfies VisitNameableReason;

/** What a Visit form says when the Doula chosen cannot be named: the marker's
 * own fact, then what to do next (GOV.UK's error-message rule). "Once an
 * Offer is accepted" holds whether an Offer is unsent, open, or answered
 * "available" and not booked (#4289).
 *
 * Lenient on an unrecognized token, for the reason `roleLabel` gives: a
 * reason the BFF grows before this map catches up still blocks the
 * choice, rather than throwing the screen away over a word. */
function unnameableMessage(reason: string | undefined, name: string): string {
	if (reason === CONTRACTOR_WITHOUT_ACCEPTED_OFFER) {
		return `${name} has ${NO_ACCEPTED_OFFER} for this care. Select another Doula, or choose ${firstName(name)} once an Offer is accepted.`;
	}
	if (reason === CONTRACTOR_REMOVED) {
		return `${name} was removed from this care. Select another Doula, or choose ${firstName(name)} once a new Offer is accepted.`;
	}
	if (reason === CONTRACTOR_WORK_ENDED) {
		return `${name}'s work here has ended. Select another Doula, or choose ${firstName(name)} once a new Offer is accepted.`;
	}
	return `${name} can't go on a Visit for this care yet. Select another Doula.`;
}

/** The name copy calls a person by once the screen knows who it is
 * (the brief's Voice rule 2, #2092): the first word of the name on
 * record, or the whole of it when it is one word. `split` always gives
 * back at least one element, so `[0]` is always there. */
function firstName(name: string): string {
	return name.trim().split(/\s+/, 1).join('');
}

const NO_ACCEPTED_OFFER = 'no accepted Offer';

/** The status of a Doula who cannot be named on a Visit here, or `''`: every
 * Visit form's words for it. In a picker it is part of the option's text,
 * not a color or a bare `disabled`, so a person listening hears it too.
 * `timeZone` is the Practice's, which decides whether the day needs a year. */
export function assigneeStatus({ nameable, reason, endedOn }: VisitAssignee, timeZone: string): string {
	if (nameable) return '';
	if (!endedOn) return NO_ACCEPTED_OFFER;
	return `${reason === CONTRACTOR_REMOVED ? 'removed' : 'work ended'} ${formatCalendarDayThisYear(endedOn, timeZone)}`;
}

/**
 * The one derived option list both Visit pickers read (#911). Nobody is
 * dropped -- a contractor who has not accepted an Offer is precisely the
 * person an Admin is trying to get onto the birth -- and the ones who
 * cannot be named say so in their own label.
 *
 * One derivation, not one per picker: two independently filtered lists on
 * one page is the failure this exists to close. It is `doulaOptions` plus
 * one marking rather than a second list-builder, so #909's per-caller and
 * per-Visit axes -- who is me, who already holds this Visit -- and this
 * ticket's per-Engagement one land on the same rows in the same order:
 * exclusion first, then "(you)", then `assigneeStatus`. The
 * caller's own row is always nameable (she takes the self rule), so no
 * name ever carries both markers.
 */
export function visitAssigneeOptions(
	assignees: readonly VisitAssignee[],
	timeZone: string,
	context: DoulaPickerContext = {}
): LabeledValue[] {
	const statusById = new Map(assignees.map((assignee) => [assignee.staffId, assigneeStatus(assignee, timeZone)]));
	return doulaOptions(assignees, context).map((option) => {
		const status = statusById.get(option.value);
		return status ? { ...option, label: `${option.label} (${status})` } : option;
	});
}

/**
 * Who an Owner or an Admin can put on one Engagement herself (#2230):
 * the Doulas the BFF calls nameable here, less the ones already on it.
 * Nameable is the same rule the write reads
 * (`attachment.Membership.WhyNotAttachable`), so a contractor who holds
 * neither Owner nor Admin is not offered: she goes on by an Offer. Her
 * own row comes first, marked "(you)", as on the Start work form.
 */
export function attachableDoulaOptions(
	assignees: readonly VisitAssignee[],
	context: { attachedStaffIds: readonly string[]; callerStaffId?: string }
): LabeledValue[] {
	const attached = new Set(context.attachedStaffIds);
	return doulaOptions(
		assignees.filter((assignee) => assignee.nameable && !attached.has(assignee.staffId)),
		{ callerStaffId: context.callerStaffId }
	);
}

/**
 * The refusal a picker shows *instead of sending the request*, or the
 * empty string when the choice is fine.
 *
 * A hard block with the route out, prevented here and still enforced at
 * the BFF (`decideEligible`) -- never a dismissible warning, and
 * never letting the BFF's own `400` be the first a person hears of it.
 * An id that is not on the list at all is not this function's refusal to
 * make: an empty picker is its caller's own `required`-shaped check
 * (#1228: the reassign and Add a Visit pickers on the Engagement detail
 * route both make one, now that neither can lean on the browser's own
 * refusal), and an unknown id is the BFF's.
 */
export function assigneeBlock(assignees: readonly VisitAssignee[], staffId: string): string {
	const chosen = assignees.find((assignee) => assignee.staffId === staffId);
	if (!chosen || chosen.nameable) return '';
	return unnameableMessage(chosen.reason, chosen.name);
}

/**
 * Who a new Visit is for, as the add forms ask it (#909, #911): on the
 * Engagement's Visits and on the Schedule. `assignees` is `undefined` for a
 * reader who may not name a colleague, a plain Doula, who is never asked
 * and sends no one: the BFF reads that as her own Visit. One nameable
 * Doula in the Practice is the answer without a question. Otherwise the
 * picker opens on the birth's own Doula (#2420, #4502): the only one on it,
 * or the reader where the reader is one of several.
 */
export interface NewVisitAssignee {
	options: LabeledValue[];
	isAsked: boolean;
	/**
	 * The answer standing before anyone chooses: a Doula's id, or `''`.
	 */
	standing: string;
}

export function newVisitAssignee(
	assignees: readonly VisitAssignee[] | undefined,
	callerStaffId: string,
	onBirth: readonly string[],
	timeZone: string
): NewVisitAssignee {
	if (assignees === undefined) return { options: [], isAsked: false, standing: '' };
	const options = visitAssigneeOptions(assignees, timeZone, { callerStaffId });
	const only = soleOf(options);
	if (only && !assigneeBlock(assignees, only.value)) return { options, isAsked: false, standing: only.value };
	const attached = assignees.filter((doula) => doula.nameable && onBirth.includes(doula.staffId)).map(({ staffId }) => staffId);
	const own = attached.includes(callerStaffId) ? callerStaffId : '';
	return { options, isAsked: true, standing: soleOf(attached) ?? own };
}

/**
 * The line a form shows before a save that would put someone on the birth
 * (#4502), or `''`: naming a Doula on a Visit attaches that Doula, the
 * reader included. `staffId` of `''` is the reader's own Visit.
 */
export function birthAdditionLine(
	staffId: string,
	birth: {
		onBirth: readonly string[];
		assignees: readonly VisitAssignee[] | undefined;
		callerStaffId: string;
		/**
		A Visit of the reader's own attaches the reader (`isAttachedByOwnVisit`).
		*/
		doesCallerJoin: boolean;
	}
): string {
	const chosen = staffId || birth.callerStaffId;
	if (birth.onBirth.includes(chosen)) return '';
	if (chosen === birth.callerStaffId) return birth.doesCallerJoin ? 'Adds you to this birth' : '';
	const named = birth.assignees?.find((doula) => doula.staffId === chosen);
	return named?.nameable ? `Adds ${named.name} to this birth` : '';
}

/**
 * `birthAdditionLine` for several Visits saved at once: each person once.
 */
export function birthAdditionLines(staffIds: readonly string[], birth: Parameters<typeof birthAdditionLine>[1]): string[] {
	const lines = staffIds.map((staffId) => birthAdditionLine(staffId, birth)).filter(Boolean);
	return [...new Set(lines)];
}

/**
 * Why a new Visit cannot be sent for `staffId`, or `''`: nobody chosen, once
 * a save was tried, or somebody this Engagement cannot admit (#911, #1228).
 */
export function newVisitRefusal(assignees: readonly VisitAssignee[] | undefined, staffId: string, hasAttempted: boolean): string {
	if (assignees === undefined) return '';
	if (!staffId) return hasAttempted ? 'Select who this Visit is for' : '';
	return assigneeBlock(assignees, staffId);
}

/** Loads who may be named on a Visit at one Engagement: every Doula on
 * the Practice's roster, each marked with whether this Engagement admits
 * her now. Throws with the response body text on a non-2xx response,
 * the same `RefusalError` `loadStaff` throws. */
export async function loadVisitAssignees(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<VisitAssignee[]> {
	const response = await fetcher(...routeRequest(ASSIGNEES, { practiceId, engagementId }));
	if (!response.ok) {
		throw await refusalError(response);
	}
	const body = await readRoute(ASSIGNEES, response);
	return body.items;
}

/** `loadVisitAssignees`, with a refusal answered as an absence rather
 * than a throw: `undefined` is "this reader may not name a colleague"
 * (#274), and `[]` is a Practice with no Doulas yet. Only a 401 and a
 * role's 403 are that absence. A locked Practice's 403, a 500 or a dropped
 * connection is thrown, or an outage would read as a lost permission. */
export async function loadVisitAssigneesOrNone(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string
): Promise<VisitAssignee[] | undefined> {
	try {
		return await loadVisitAssignees(fetcher, practiceId, engagementId);
	} catch (error) {
		if (isRosterRefusal(error)) {
			return undefined;
		}
		throw error;
	}
}
