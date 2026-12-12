import { redirect, error } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { apiFetch, isMFARequired, isTermsAgreementRequired } from '#lib/api.js';
import { apiErrorMessage } from '#lib/apiErrorMessage.js';
import { decideLanding, type Membership, type SessionInfo } from '#lib/landing.js';
import { PRACTICE_SESSION_DEPENDENCY, noteSessionRead, sessionHeldFor } from '#lib/practiceSession.js';
import { staffLoginAfterRefusal } from '#lib/sessionEnded.js';
import type { BillingMode } from '#lib/invoice.js';
import type { LayoutLoad } from './$types';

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
}

/**
 * One material version of the Terms of Service or the Privacy Policy
 * that has started and that no Owner of this Practice has agreed to
 * (staffauth.DueVersion). `document` is `terms` or `privacy`, `version`
 * the date it took effect, `change` the line from its own record that
 * says what changed.
 */
export interface DueVersion {
	document: 'terms' | 'privacy';
	name: string;
	version: string;
	change: string;
}

const agreementPath = (practiceId: string) => resolve('/practices/[practiceId]/agreement', { practiceId });

// The one route the deletion lockout leaves open regardless of role
// (staffauth.Middleware's isPracticeSessionRoute) -- this load redirects
// straight there once pendingDeletion comes back true, so an Owner lands
// on the restore screen and every other role lands on that same screen's
// own "Only a Practice Owner..." notice, instead of every other route
// under this Practice refusing one 403 at a time.
const deleteSettingsPath = (practiceId: string) =>
	resolve('/practices/[practiceId]/settings/delete', { practiceId });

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
 */
export const load: LayoutLoad = async ({
	params,
	url,
	depends,
	fetch
}): Promise<{ session: PracticeSession; sessionRefused?: true }> => {
	depends(PRACTICE_SESSION_DEPENDENCY);
	let response: Response;
	try {
		response = await apiFetch(`/api/practices/${params.practiceId}/session`, {}, fetch);
	} catch (error_) {
		const held = sessionHeldFor<PracticeSession>(params.practiceId);
		if (held === undefined) throw error_;
		return { session: held };
	}

	const returnTo = `${url.pathname}${url.search}`;
	if (response.status === 401) {
		redirect(303, staffLoginAfterRefusal(returnTo));
	} else if (await isMFARequired(response)) {
		redirect(303, `${resolve('/(signed-out)/mfa/enroll')}?returnTo=${encodeURIComponent(url.pathname)}`);
	} else if (await isTermsAgreementRequired(response)) {
		// The session read is left open while an agreement is due, so this
		// is not reached today; were it ever refused, it is still not a
		// stale Membership.
		redirect(303, agreementPath(params.practiceId));
	} else if (response.status === 403 || response.status === 404) {
		await redirectAwayFromStalePractice(returnTo, fetch);
	} else if (!response.ok) {
		const kept =
			sessionHeldFor<PracticeSession>(params.practiceId) ?? (await sessionFromMembership(params.practiceId, fetch));
		if (kept === undefined) error(response.status, await apiErrorMessage(response));
		return { session: kept, sessionRefused: true };
	}

	const body: {
		staffId: string;
		practiceName: string;
		roles: string[];
		isContractor: boolean;
		pendingDeletion: boolean;
		secondFactor: boolean;
		agreementDue?: DueVersion[];
		hasClients: boolean;
		hasOtherDoulas: boolean;
		hasMultipleDoulas: boolean;
		hasOtherStaff: boolean;
		hasOtherOwnerOrAdmin: boolean;
		clientsCanPay: boolean;
		billingMode?: BillingMode;
		timezone: string;
	} = await response.json();

	if (body.pendingDeletion && url.pathname !== deleteSettingsPath(params.practiceId)) {
		redirect(303, deleteSettingsPath(params.practiceId));
	}

	// #1549: an Owner whose Practice waits on her agreement sees the one
	// screen that asks, before anything else here. Deletion stays one
	// press away from it (ADR-0048), so its screen is let through too.
	if (
		(body.agreementDue?.length ?? 0) > 0 &&
		url.pathname !== agreementPath(params.practiceId) &&
		url.pathname !== deleteSettingsPath(params.practiceId)
	) {
		redirect(303, agreementPath(params.practiceId));
	}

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
		timezone: body.timezone
	};
	noteSessionRead(session);
	return { session };
};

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
	const staffResponse = await apiFetch('/api/staff/session', {}, fetcher);
	if (!staffResponse.ok) return undefined;
	const staff: Omit<SessionInfo, 'memberships'> & { memberships: (Membership & { timezone: string })[] } =
		await staffResponse.json();
	const membership = staff.memberships.find((each) => each.practiceId === practiceId);
	if (membership === undefined) return undefined;
	return {
		practiceId,
		staffId: staff.staffId,
		practiceName: membership.practiceName,
		roles: membership.roles,
		isContractor: membership.employmentType === 'contractor',
		secondFactor: staff.secondFactor,
		timezone: membership.timezone
	};
}

/**
 * #748's landing decision for a session whose current Practice just
 * refused it. Always throws -- either a redirect to where she still
 * belongs, or to `/no-practice` once there is nowhere left.
 */
async function redirectAwayFromStalePractice(returnTo: string, fetcher: typeof globalThis.fetch): Promise<never> {
	const staffResponse = await apiFetch('/api/staff/session', {}, fetcher);

	if (staffResponse.status === 401) {
		redirect(303, staffLoginAfterRefusal(returnTo));
	}

	if (staffResponse.ok) {
		const session: SessionInfo = await staffResponse.json();
		const landing = decideLanding(session);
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
