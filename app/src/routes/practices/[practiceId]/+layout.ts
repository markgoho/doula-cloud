import { redirect, error } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { apiFetch, isMFARequired, isTermsAgreementRequired } from '#lib/api.js';
import { apiErrorMessage } from '#lib/apiErrorMessage.js';
import { decideLanding } from '#lib/landing.js';
import { PRACTICE_SESSION_DEPENDENCY, noteSessionRead, practiceDetour, sessionHeldFor } from '#lib/practiceSession.js';
import { staffLoginAfterRefusal } from '#lib/sessionEnded.js';
import { forgetPractice } from '#lib/deviceStore.js';
import { forgetHeldReads, holdScope } from '#lib/heldReads.svelte.js';
import { rememberPracticeColors } from '#lib/personHue.js';
import { rememberPracticePictures } from '#lib/personPictures.svelte.js';
import type { BillingMode } from '#lib/invoice.js';
import { openTypedForms } from '#lib/typedForms.js';
import { holdDevice } from '#lib/deviceCopy.js';
import type { LayoutLoad } from './$types';
import { readRoute, routeRequest } from '#lib/bffRoute.js';
import type { FlagKey, StaffauthDueVersion } from '#lib/bff.generated.js';

/**
 * What one Practice is to the signed-in Staff member: her roles and
 * employment type there, resolved once by `staffauth.Middleware`
 * (api/internal/staffauth/middleware.go) and read back here. Every
 * route under `practices/[practiceId]` reads `page.data.session`
 * (via `#lib/appState.svelte.js`) instead of fetching this endpoint
 * itself -- #835's "resolve the Membership once per navigation."
 */
export interface PracticeSession {
	practiceId: string;
	// #909: required, unlike `pendingDeletion` below -- that flag is
	// conditional, but every session has a caller, so a route may read
	// this one without a fallback. The Add-a-Visit picker reads it to
	// find which roster entry is the signed-in person.
	staffId: string;
	practiceName: string;
	roles: string[];
	isContractor: boolean;
	// #871: optional, not carried by every route fixture's `pageData.session`
	// -- true only while this Practice is between initiate and finalize.
	// settings/delete reads it to tell a non-Owner why she landed here,
	// rather than the generic "Only a Practice Owner..." notice every
	// other Owner-only setting shows.
	pendingDeletion?: boolean;
	// #1532: whether this session showed a second factor at sign-in. The
	// five screens whose act needs one (`SecondFactorNeeded`) read it to
	// say so before she tries; the BFF's own seam is what refuses. This
	// load always sets it. It is optional only so the route fixtures that
	// predate it need not restate it; a screen reads it through
	// `hasSecondFactor` (#lib/roles.ts), which counts only `false` as none.
	secondFactor?: boolean;
	// #1549 (ADR-0053): the material versions an Owner of this Practice
	// has to agree to before she enters it. Only an Owner's session
	// carries it, and only while something is due. This load sends her to
	// the agreement screen while it is set; the BFF is what refuses.
	agreementDue?: DueVersion[];
	// #2183 (TB-G10): whether the Practice holds any Client yet, the
	// Practice's answer for every caller. The Staff top bar leaves out the
	// sections that can only be empty without one. This load always sets
	// it; it is optional so the route fixtures that predate it need not
	// restate it, and only `false` narrows the bar.
	hasClients?: boolean;
	// #2675: whether anyone besides her holds the Doula role at this
	// Practice. The Clients list draws "Only my Clients" only where it can
	// change the list. This load always sets it; only `false` hides the
	// switch.
	hasOtherDoulas?: boolean;
	// #3122: whether two or more Doulas hold the role at this Practice, and
	// whether anyone besides her is on Staff. Read through `hasDoulaChoice`
	// and `hasOtherStaff` (#lib/roles.ts); this load always sets them, and
	// only `false` hides what they gate.
	hasMultipleDoulas?: boolean;
	hasOtherStaff?: boolean;
	hasOtherOwnerOrAdmin?: boolean;
	// #2293: whether Clients can pay this Practice through Stripe (#270),
	// so the Invoices list draws its Notice above the rows on the first
	// frame. This load always sets it; only `false` draws the Notice.
	clientsCanPay?: boolean;
	// #2200: practices.billing_mode, absent until the Practice has chosen
	// one. A Practice that bills by hand is paid without Stripe, so the
	// Invoices list's Notice is for the other two.
	billingMode?: BillingMode;
	// #2867 (ADR-0036): practices.timezone, the IANA zone the Practice's
	// days and times are read in on every screen that shows a Visit. This
	// load always sets it.
	timezone: string;
	// #4294 (ADR-0036): practices.on_call_changes_at, the time of day on call
	// passes to the next day's Doula. `onCallClockOf` reads it with `timezone`.
	onCallChangesAt: string;
	// #2732: the Flags that are on for this Practice, absent when none is. It
	// decides what a screen draws; the BFF is what refuses (docs/flags.md).
	flags?: FlagKey[];
}

/**
 * One material version of the Terms of Service or the Privacy Policy
 * that has started and that no Owner of this Practice has agreed to
 * (staffauth.DueVersion). `document` is `terms` or `privacy`, `version`
 * the date it took effect, `change` the line from its own record that
 * says what changed.
 */
export type DueVersion = StaffauthDueVersion;

const SESSION = 'GET /api/practices/{practiceId}/session' as const;
const STAFF_SESSION = 'GET /api/staff/session' as const;
const [STAFF_SESSION_PATH] = routeRequest(STAFF_SESSION, {});

const agreementPath = (practiceId: string) => resolve('/practices/[practiceId]/agreement', { practiceId });

/**
 * Loads through SvelteKit's `load`, not the app's usual onMount-fetch,
 * for the same reason `engagements/[engagementId]/+layout.ts` does: every
 * descendant route reads `page.data.session` before first paint instead
 * of re-fetching `/api/practices/${practiceId}/session` itself. `apiFetch`,
 * not `apiFetchWithSession`: that helper's 401 handling calls `goto()`,
 * the wrong tool mid-`load` (#471's rule).
 *
 * #606: a 403 carrying `{code: "MFA_REQUIRED"}` is a live session barred
 * from *this* Practice only, not a stale Membership -- it routes to
 * enrollment instead, the same as `apiFetchWithSession` does for every
 * other fetch, carrying `returnTo` so enrollment can send her back here.
 * `apiFetch`, not `apiFetchWithSession`, does not run this check itself,
 * so this `load` runs it before the stale-Membership branch below can
 * misread an MFA refusal as one.
 *
 * #871: `pendingDeletion` on a successful response is a live Membership
 * at a Practice mid-deletion, not a refusal at all -- `.../session` is
 * the one route `staffauth.Middleware` leaves open to every role while
 * a Practice is locked, precisely so this `load` can read the flag and
 * send everyone to `settings/delete`: an Owner to the restore screen,
 * everyone else to that same screen's own locked notice (`pendingDeletion`
 * rides along on the returned session for exactly that), rather than
 * each of this Practice's other routes refusing her one 403 at a time.
 *
 * #748: any other 403, or a 404, here means this session no longer
 * belongs to this Practice -- either she was removed from it, or her
 * Staff row is gone entirely. Either way `/api/staff/session` is what
 * says where she belongs now, decided through `decideLanding` -- the
 * same function `/` uses -- so this is the one place that decision
 * lives, not a copy per route: a Practice she still belongs to (another
 * Membership, or the same one back if this read raced a write) is where
 * she lands, and `/no-practice` is the fallback only once there truly is
 * nowhere else.
 *
 * #3226: any other refusal keeps the session last read for this Practice,
 * as a read with no connection does, or else builds one from her
 * Membership on `/api/staff/session`, and says so through
 * `sessionRefused`, so the page still draws what its own reads gave it.
 *
 * #3603 (ADR-0078): the address is read untracked, so the session is read
 * when the Practice is entered and when `PRACTICE_SESSION_DEPENDENCY` is
 * invalidated, not on every move inside the Practice, which would hold each
 * click for a round trip before a held page could draw. A move inside the
 * Practice is checked against the session already read by
 * `practices/+layout.svelte` (`practiceDetour`), and every read stays
 * refused by the service.
 */
export const load: LayoutLoad = async (event): Promise<PracticeRead> => {
	const read = await readPractice(event);
	// Before a form is drawn, so it opens with what was typed before a reload (#1934).
	await openTypedForms(() => holdDevice(event.params.practiceId));
	return read;
};

interface PracticeRead {
	session: PracticeSession;
	sessionRefused?: true;
}

async function readPractice({
	params,
	url,
	depends,
	fetch,
	untrack
}: Parameters<LayoutLoad>[0]): Promise<PracticeRead> {
	depends(PRACTICE_SESSION_DEPENDENCY);
	const { pathname, search } = untrack(() => ({ pathname: url.pathname, search: url.search }));
	let response: Response;
	try {
		const [path] = routeRequest(SESSION, { practiceId: params.practiceId });
		response = await apiFetch(path, {}, fetch);
	} catch (error_) {
		const held = sessionHeldFor<PracticeSession>(params.practiceId);
		if (held === undefined) throw error_;
		return { session: held };
	}

	const returnTo = `${pathname}${search}`;
	if (response.status === 401) {
		redirect(303, staffLoginAfterRefusal(returnTo));
	} else if (await isMFARequired(response)) {
		redirect(303, `${resolve('/(signed-out)/mfa/enroll')}?returnTo=${encodeURIComponent(returnTo)}`);
	} else if (await isTermsAgreementRequired(response)) {
		// The session read is left open while an agreement is due, so this
		// is not reached today; were it ever refused, it is still not a
		// stale Membership.
		redirect(303, agreementPath(params.practiceId));
	} else if (response.status === 403 || response.status === 404) {
		forgetHeldReads();
		await forgetPractice(params.practiceId);
		await redirectAwayFromStalePractice(returnTo, fetch);
	} else if (!response.ok) {
		const kept =
			sessionHeldFor<PracticeSession>(params.practiceId) ?? (await sessionFromMembership(params.practiceId, fetch));
		if (kept === undefined) error(response.status, await apiErrorMessage(response));
		return { session: kept, sessionRefused: true };
	}

	const body = await readRoute(SESSION, response);

	const detour = practiceDetour(params.practiceId, pathname, body);
	if (detour !== undefined) redirect(303, detour);

	const session: PracticeSession = {
		practiceId: params.practiceId,
		staffId: body.staffId,
		practiceName: body.practiceName,
		roles: body.roles,
		isContractor: body.isContractor,
		pendingDeletion: body.pendingDeletion,
		secondFactor: body.secondFactor,
		agreementDue: body.agreementDue,
		hasClients: body.hasClients,
		hasOtherDoulas: body.hasOtherDoulas,
		hasMultipleDoulas: body.hasMultipleDoulas,
		hasOtherStaff: body.hasOtherStaff,
		hasOtherOwnerOrAdmin: body.hasOtherOwnerOrAdmin,
		clientsCanPay: body.clientsCanPay,
		billingMode: body.billingMode,
		timezone: body.timezone,
		onCallChangesAt: body.onCallChangesAt,
		flags: body.flags
	};
	noteSessionRead(session);
	rememberPracticePictures(params.practiceId, body.pictures);
	rememberPracticeColors(body.colors);
	holdScope(`staff ${body.staffId} ${params.practiceId}`);
	return { session };
}

/**
 * What her Membership says about this Practice, for a session read that was
 * refused with nothing held. The facts only the Practice session carries,
 * such as `hasClients`, stay unset, and so draw as a session that has not
 * said. Not noted as read: it is not the Practice's own answer.
 */
async function sessionFromMembership(
	practiceId: string,
	fetcher: typeof globalThis.fetch
): Promise<PracticeSession | undefined> {
	const staffResponse = await apiFetch(STAFF_SESSION_PATH, {}, fetcher);
	if (!staffResponse.ok) return undefined;
	const staff = await readRoute(STAFF_SESSION, staffResponse);
	const membership = staff.memberships.find((each) => each.practiceId === practiceId);
	if (membership === undefined) return undefined;
	rememberPracticeColors();
	return {
		practiceId,
		staffId: staff.staffId,
		practiceName: membership.practiceName,
		roles: membership.roles,
		isContractor: membership.employmentType === 'contractor',
		secondFactor: staff.secondFactor,
		timezone: membership.timezone,
		onCallChangesAt: membership.onCallChangesAt,
		flags: membership.flags
	};
}

/**
 * #748's landing decision for a session whose current Practice just
 * refused it. Always throws -- either a redirect to where she still
 * belongs, or to `/no-practice` once there is nowhere left.
 */
async function redirectAwayFromStalePractice(returnTo: string, fetcher: typeof globalThis.fetch): Promise<never> {
	const staffResponse = await apiFetch(STAFF_SESSION_PATH, {}, fetcher);

	if (staffResponse.status === 401) {
		redirect(303, staffLoginAfterRefusal(returnTo));
	}

	if (staffResponse.ok) {
		const landing = decideLanding(await readRoute(STAFF_SESSION, staffResponse));
		if (landing.type === 'redirect') {
			redirect(303, resolve('/practices/[practiceId]', { practiceId: landing.practiceId }));
		} else if (landing.type === 'picker') {
			// `/` re-probes and renders the picker itself (#357) -- reusing
			// its own load rather than a second copy of the same list here.
			redirect(303, resolve('/(signed-out)'));
		}
	}

	redirect(303, resolve('/(signed-out)/no-practice'));
}
