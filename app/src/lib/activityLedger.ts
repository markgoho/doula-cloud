/**
 * #486's activity ledger, the shape every surface it appears on shares:
 * the practice-wide feed on the hub, the record-scoped ledger on the
 * staff Engagement page, and the same record-scoped read behind the
 * Client portal's own closed disclosure. One DTO
 * (activityfeed.Entry, api/internal/activityfeed/activityfeed.go --
 * engagement.ActivityEntry is the same shape plus the optional `detail`
 * sentence #887 added, which no screen reads). Staff
 * read it as Activity entries (`activityEntry.ts`, #3624); the Client
 * portal reads `clientActivityText`.
 */

import type { IconName } from './components/atoms/Icon/manifest.js';
import type { Fetcher } from './fetcher.js';

import { readRoute, routePath } from './bffRoute.js';
import { refusalError } from './formErrors.js';
import { clientActivityPhrase } from './clientRegister.js';
import type { CursorPage } from './paginatedList.svelte.js';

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
	 * Client.
	 */
	subjectName?: string;
	action: string;
	actorKind: string;
	actorName: string;
	actorStaffId?: string;
	createdAt: string;
	/**
	 * The Staff readers' own (#3623): the Practice-wide feed and the
	 * Engagement's ledger send them, the Client portal never does (#1150).
	 * `facts` and `count` come on the Practice-wide feed only.
	 */
	id?: string;
	group?: ActivityGroup;
	opens?: ActivityOpens;
	facts?: ActivityFacts;
	count?: number;
	/**
	An edit that folds into its run, drawn smaller (#3624).
	*/
	small?: boolean;
}

/**
Mirrors activity.Group (api/internal/activity/catalog.go).
*/
export type ActivityGroup = 'care' | 'money' | 'doulas' | 'practice';

/**
 * Mirrors activitypage.Opens: what an entry opens for this reader, as the
 * kind of thing and the ids its address needs. Absent when the thing is
 * gone, was never there, or this reader may not read it.
 */
export interface ActivityOpens {
	kind:
		| 'engagement'
		| 'contract'
		| 'invoice'
		| 'visit'
		| 'offers'
		| 'doula_fees'
		| 'superbill'
		| 'claim'
		| 'care_plan'
		| 'birth_plan'
		| 'client'
		| 'consultation_request'
		| 'staff'
		| 'settings';
	engagementId?: string;
	clientId?: string;
	contractId?: string;
	invoiceId?: string;
	visitId?: string;
	offerId?: string;
	superbillId?: string;
	claimId?: string;
	requestId?: string;
	staffId?: string;
	section?: string;
}

/**
Mirrors activitypage.Detail: what the entry says, as values, never a sentence.
*/
export interface ActivityFacts {
	kind: 'amount' | 'change' | 'doula' | 'care' | 'export' | 'reason' | 'gap';
	values: Record<string, unknown>;
}

/**
 * A raw action string ("invoice_raised") turned into a sentence-cased
 * phrase ("Invoice raised"). No ledger prints it any more: Staff read an
 * action's title (`activityEntry.ts`, #3624) and a Client the register's
 * phrase (#708). It stays as the Membership history's fallback
 * (`membershipHistory.ts`).
 */
export function describeActivityAction(action: string): string {
	const spaced = action.replaceAll('_', ' ');
	return spaced.charAt(0).toUpperCase() + spaced.slice(1);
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
 * The line the Client portal's disclosure reads for an entry: the Client
 * register's own fixed phrase for the action instead of the staff-facing
 * words (#708). It reads the action alone, so no name a Staff reader is
 * given can reach a Client.
 */
export function clientActivityText(row: ActivityEntry): string {
	return clientActivityPhrase(row.action);
}

/** One page of the same Engagement's ledger, read from the Client portal
 * (#486 AC5) -- portal.ActivityHandler, behind the closed disclosure. */
export async function loadPortalActivityPage(
	fetcher: Fetcher,
	engagementId: string,
	cursor: string
): Promise<CursorPage<ActivityEntry>> {
	const route = 'GET /api/portal/engagements/{engagementId}/activity';
	const response = await fetcher(routePath(route, { engagementId }, cursor ? new URLSearchParams({ cursor }) : undefined));
	if (!response.ok) throw await refusalError(response);
	return readRoute(route, response);
}
