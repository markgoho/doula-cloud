import { parseJson, readJson } from '#lib/readJson.js';
import { defined } from '../src/testing/defined';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { bffUrl } from './bffUrl';
import { API_URL, E2E_EMULATOR_HOST, E2E_EMULATOR_PORT } from './ports';
import { sessionCookieFrom, signIn } from './auth';
import {
	seedClientPortalUser,
	seedEngagement,
	seedPracticeRate,
	readStaffInviteToken,
	MAILBOX_URL
} from './stack';
import { drainOutbox, drainUntilMailArrives, readMailbox } from './outboxMail';
import { acceptStaffInvite, seedFoundingOwner, uniqueEmail } from './staffSignup';

// The subject portalauth's magic-link Compose gives the sign-in mail --
// the wait below and the click that follows it are about one message, so
// they name it once.
const MAGIC_LINK_SUBJECT = 'Your DoulaCloud sign-in link';

// The Firebase Auth emulator and the Go BFF -- both host processes -- see
// e2e/global-setup.ts and e2e/stack.ts for how these get started.
const EMULATOR_URL = `http://${E2E_EMULATOR_HOST}:${E2E_EMULATOR_PORT}`;

/**
 * Signs a Client into the portal through the real magic-link flow
 * (#617): request a link, drain the outbox the way Cloud Scheduler
 * would, and walk the sandbox mailbox (e2e/mailbox.ts) as a browser --
 * opening the message and clicking what is in it, the same shape
 * mail-delivery.e2e.ts walks a Staff invitation. A Client has no
 * password any more, so this is the only way anything reaches the
 * portal now; every spec that needs a signed-in Client for some *other*
 * feature under test calls this rather than re-walking the mailbox
 * itself.
 *
 * Presses through #610's warning when it appears. Several specs drive
 * the Staff half of a feature and then the Client half in the same
 * browser context, so the Continue arrives carrying a live Staff
 * session and the BFF refuses it once, exactly as it would for a doula
 * who is also a Client. Pressing on is what she would do, and what the
 * spec means; the warning itself is asserted where it is the subject,
 * in client-portal-login.e2e.ts.
 *
 * `waitFor`, not `isVisible`: the warning button only exists once the
 * redeem POST has round-tripped and re-rendered the page, which takes
 * longer than the moment `.click()` above resolves (a click resolves
 * once the event dispatches, not once whatever it triggered finishes).
 * `isVisible` checks the DOM once, synchronously, so it raced that
 * round trip and read "not there yet" as "never coming" -- flaky in
 * exactly the run where the fetch was slow enough to still be pending.
 * `waitFor` polls until the button appears or this timeout elapses,
 * which is the outcome for a browser with no Staff session to warn
 * about at all.
 */
export async function signInPortalClient(page: Page, request: APIRequestContext, email: string): Promise<void> {
	await openMagicLink(page, request, email);
	await page.getByRole('button', { name: 'Continue' }).click();

	const pressThrough = page.getByRole('button', { name: 'Continue and sign out' });
	try {
		await pressThrough.waitFor({ state: 'visible', timeout: 2000 });
	} catch {
		return;
	}
	await pressThrough.click();
}

/**
 * Everything before the Continue press: request a link, drain the
 * outbox, and walk the mailbox until the redeem page is open with the
 * token in its URL. Split out of signInPortalClient for the one spec
 * that is about what the press does rather than about being signed in
 * afterwards -- #610's eviction warning, which is only visible between
 * the first press and the second.
 */
export async function openMagicLink(page: Page, request: APIRequestContext, email: string): Promise<void> {
	const requested = await request.post(bffUrl('POST /api/portal/magic-link/request', {}), { data: { email } });
	expect(requested.ok(), `magic-link request failed: ${requested.status()}`).toBe(true);
	await followMagicLink(page, request, email);
}

/**
 * The mailbox half of openMagicLink, for a spec whose link was asked for
 * through the login screen itself (#2496, so the page she opened rides
 * with the request).
 */
export async function followMagicLink(
	page: Page,
	request: APIRequestContext,
	email: string,
	{ nth = 1 }: { nth?: number } = {}
): Promise<void> {
	if (nth > 1) {
		await followNthMagicLink(page, request, email, nth);
		return;
	}
	// Drained until this Client's own link has arrived, not once (#1141):
	// outboxMail.ts writes out why one drain and one read cannot mean "my
	// row was processed". It matters more here than anywhere, because the
	// mailbox page below renders once and never refreshes itself -- so
	// arriving there early is a timeout on a link that was never in the
	// page, not a wait for one on its way.
	await drainUntilMailArrives(
		request,
		'process-portal-magic-link-outbox',
		email,
		MAGIC_LINK_SUBJECT
	);

	await page.goto(`${MAILBOX_URL}/inbox/${encodeURIComponent(email)}`);
	await page.getByRole('link', { name: MAGIC_LINK_SUBJECT }).click();
	await page.getByRole('link', { name: /\/portal\/sign-in#token=/ }).click();
}

function signInMails<T extends { subject: string }>(inbox: T[]): T[] {
	return inbox.filter((message) => message.subject === MAGIC_LINK_SUBJECT);
}

// A second link for one address (#2534): the subject alone would match the
// first mail, so this waits for the nth and opens that one by its id.
async function followNthMagicLink(page: Page, request: APIRequestContext, email: string, nth: number): Promise<void> {
	await expect
		.poll(async () => {
			await drainOutbox(request, 'process-portal-magic-link-outbox');
			return signInMails(await readMailbox(request, email)).length;
		})
		.toBeGreaterThanOrEqual(nth);
	const links = signInMails(await readMailbox(request, email));
	await page.goto(`${MAILBOX_URL}/inbox/${encodeURIComponent(email)}/${defined(links[nth - 1]).id}`);
	await page.getByRole('link', { name: /\/portal\/sign-in#token=/ }).click();
}

/**
 * The password every seeded account here is given -- these are emulator
 * fixtures, so it only has to satisfy Identity Platform's length rule.
 */
export const PORTAL_CLIENT_PASSWORD = 'password123';

export interface SeededPortalClient {
	practiceId: string;
	staffId: string;
	clientId: string;
	engagementId: string;
	staffEmail: string;
	// A session with no second factor (see seedPortalClient).
	staffHeaders: { Cookie: string };
	// The Owner's signup idToken and localId, for a caller that enrolls a
	// second factor of its own with mfa.ts's signInEnrolled.
	staffIdToken: string;
	staffLocalId: string;
	clientEmail: string;
}

/** The fields a caller states about a seeded Client. Only the names,
 * because ADR-0017's match query is what these fixtures exist to feed and
 * the name columns are the only part of it a spec ever sets deliberately
 * -- everything else on the record is left at whatever the create
 * endpoint defaults to. */
export interface NewClientFields {
	givenName: string;
	familyName?: string;
}

/**
 * Provisions a plain Client at an existing Practice -- no portal account,
 * no Identity Platform user, nothing but the record itself. The sibling
 * of `seedPortalClient` for the specs that only need a Client to exist:
 * the Client detail hub, her edit screen, and the second record a
 * match-override prompt needs something to match against.
 *
 * Takes the Staff cookie header rather than minting its own session, so a
 * caller that already signed in does not pay for a second signup.
 *
 * The email is generated rather than asked for, and generated *unique*:
 * FindMatches matches an email exactly, so a fixture that shared one with
 * another Client would collide on the email as well as on the name, and a
 * spec about a name collision would no longer be testing what it says.
 */
export async function seedClient(
	request: APIRequestContext,
	practiceId: string,
	staffHeaders: { Cookie: string },
	fields: NewClientFields
): Promise<string> {
	const created = await request.post(bffUrl('POST /api/practices/{practiceId}/clients', { practiceId }), {
		headers: staffHeaders,
		data: { ...fields, email: uniqueEmail('client') }
	});
	const body = await created.text();
	expect(created.ok(), `seedClient failed: ${created.status()} ${body}`).toBe(true);
	const { id } = parseJson<{ id: string }>(body);
	return id;
}

export interface SeededContractorDoula {
	staffId: string;
	identityUID: string;
	email: string;
	// The idToken accept-invite verified, from before any second factor
	// exists -- #606's e2e specs (mfa-required.e2e.ts) need it to drive
	// mfa.ts's enrollSecondFactor and get a fresh, claim-carrying token
	// for the same identity, without this fixture minting a signup it
	// doesn't otherwise need.
	idToken: string;
	headers: { Cookie: string };
}

/**
 * Provisions a second Staff member at an existing Practice, holding the
 * `doula` role and a contractor employment type -- neither `owner` nor
 * `admin`. Drives the real invitation and acceptance endpoints rather
 * than seeding a Membership directly, so this Doula's Membership is
 * exactly what any real accepted invite produces (roles, employment
 * type, and the `joined` membership event `AcceptInviteHandler` records).
 * The one piece no API response ever carries is the invitation's
 * plaintext token (#316) -- `readStaffInviteToken` (stack.ts) reads it
 * out of the stack instead, off the pending `staff_invite_outbox` row or,
 * if some parallel spec's outbox drain already mailed it, out of the
 * sandbox mailbox (#827).
 *
 * Takes the Owner's own cookie header, the same way `seedClient` takes
 * one, so a caller that already has an Owner session does not pay for a
 * second signup. Reusable by any spec that needs a session behind
 * ADR-0008's contractor gate, not just the one route #525 was filed for.
 */
export async function seedContractorDoula(
	request: APIRequestContext,
	practiceId: string,
	ownerHeaders: { Cookie: string },
	name = 'Casey Contractor',
	employmentType: 'contractor' | 'employee' = 'contractor'
): Promise<SeededContractorDoula> {
	const email = uniqueEmail('contractor');

	const invite = await request.post(bffUrl('POST /api/practices/{practiceId}/staff/invitations', { practiceId }), {
		headers: ownerHeaders,
		data: { email, roles: ['doula'], employmentType }
	});
	const inviteBody = await invite.text();
	expect(invite.ok(), `contractor invite failed: ${invite.status()} ${inviteBody}`).toBe(true);
	const { invitationId } = parseJson<{ invitationId: string }>(inviteBody);

	// readStaffInviteToken throws, naming both places it looked, when the
	// token is in neither -- so there is nothing left here to assert.
	const inviteToken = await readStaffInviteToken(request, invitationId);

	const signUp = await request.post(
		`${EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key`,
		{ data: { email, password: PORTAL_CLIENT_PASSWORD, returnSecureToken: true } }
	);
	expect(
		signUp.ok(),
		`contractor doula signUp failed: ${signUp.status()} ${await signUp.text()}`
	).toBe(true);
	const { idToken, localId: identityUID } = await readJson<{ idToken: string; localId: string }>(signUp);

	// AcceptInviteHandler runs before any session exists (a bootstrap
	// Bearer token, not the __session cookie) and mints the session on
	// its own response -- the same shape staff/signup uses.
	const accept = await acceptStaffInvite(request, idToken, { inviteToken, name });
	const acceptBody = await accept.text();
	expect(accept.ok(), `contractor accept-invite failed: ${accept.status()} ${acceptBody}`).toBe(true);
	const { staffId } = parseJson<{ staffId: string }>(acceptBody);

	const headers = sessionCookieFrom(accept, 'accept-invite');

	return { staffId, identityUID, email, idToken, headers };
}

/**
 * Provisions everything a Client needs to sign in to their portal: a
 * Practice with a Staff owner, a Client + Engagement at that Practice,
 * and a Portal Account (#617) linked to that Client.
 *
 * Done through the API and stack.ts's client_portal_users fixture rather
 * than through the UI, so that a spec about some *later* portal behavior
 * is not also re-proving signup, Client creation and portal provisioning.
 * A caller that also needs the Client actually signed in still calls
 * signInPortalClient itself -- that is the one real walk of the magic-link
 * flow, not something this fixture should do on every caller's behalf.
 * The Staff session and IDs come back too, for specs that go on to act as
 * the doula.
 */
export async function seedPortalClient(
	request: APIRequestContext,
	practiceName: string
): Promise<SeededPortalClient> {
	const clientEmail = uniqueEmail('client');

	const { email: staffEmail, idToken, localId, practiceId, staffId } = await seedFoundingOwner(request, {
		practiceName,
		staffName: 'Alex Owner'
	});

	// No second factor. Since #1531 an Owner enters her Practice without
	// one, and none of this fixture's calls is one of the five acts that
	// refuse a session with none. A caller that needs a second factor
	// enrolls it in its own setup, from staffIdToken and staffLocalId
	// below: accessibility.e2e.ts's Staff batch does (#1854).
	const staffHeaders = await signIn(request, API_URL, idToken);

	const createClient = await request.post(bffUrl('POST /api/practices/{practiceId}/clients', { practiceId }), {
		headers: staffHeaders,
		data: { givenName: 'Pat', familyName: 'Client', email: clientEmail }
	});
	const createClientBody = await createClient.text();
	expect(createClient.ok(), `create client failed: ${createClient.status()} ${createClientBody}`).toBe(true);
	const { id: clientId } = parseJson<{ id: string }>(createClientBody);
	const engagementId = seedEngagement(clientId, practiceId);
	// #967: PostContractHandler refuses without a rate for the
	// Engagement's kind ('birth', seedEngagement's own default).
	seedPracticeRate(practiceId);

	// A Portal Account for the Client-portal login (#617: no Identity
	// Platform account any more) -- linked to that Client via
	// client_portal_users (see stack.ts for why this is seeded directly
	// rather than through a BFF endpoint).
	seedClientPortalUser(clientEmail, clientId);

	return {
		practiceId,
		staffId,
		clientId,
		engagementId,
		staffEmail,
		staffHeaders,
		staffIdToken: idToken,
		staffLocalId: localId,
		clientEmail
	};
}
