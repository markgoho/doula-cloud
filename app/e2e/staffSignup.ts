import { parseJson, readJson } from '#lib/readJson.js';
import { expect, type APIRequestContext } from '@playwright/test';
import { bffUrl } from './bffUrl';
import { API_URL, E2E_EMULATOR_HOST, E2E_EMULATOR_PORT } from './ports';
import { signIn } from './auth';
import { verifyEmail } from './mfa';
import { retryPastRateLimit } from './rateLimit';

const EMULATOR_URL = `http://${E2E_EMULATOR_HOST}:${E2E_EMULATOR_PORT}`;

// Fifteen characters or more: the Staff rule (#1538), which the emulator does not enforce.
export const STAFF_PASSWORD = 'staff-password-123';
const FOUNDING_OWNER_PASSWORD = STAFF_PASSWORD;

/**
 * An address no other call to this function is realistically going to
 * produce: the millisecond plus six base-36 characters, which makes a
 * collision improbable rather than impossible -- the same bar every
 * other fixture address in this suite is held to.
 *
 * Random suffix, not just `Date.now()`: millisecond-only uniqueness
 * collides across parallel Playwright workers -- confirmed as a real,
 * intermittent failure across this suite, not a theoretical one.
 *
 * Per *call*, not per run. The e2e stack -- its Postgres volume and its
 * Identity Platform emulator both -- outlives a spec's retries, so a
 * fixture that hardcodes its address fails its second attempt at
 * `accounts:signUp` with `EMAIL_EXISTS` on the account its own first
 * attempt left behind, whatever the first attempt actually failed at.
 * That is the whole of #958: three attempts spent on one flake's
 * leftovers instead of on the flake.
 */
export function uniqueEmail(localPart: string, domain = 'example.com'): string {
	return `${localPart}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@${domain}`;
}

/**
 * A full name as the two fields the product stores (#1537): the first word
 * is the first name and the rest the last. Specs keep writing the name a
 * persona is known by ("Jamie Owner"); this is the one place that splits
 * it. A single word gets a last name of "Owner" so both fields are filled.
 */
export function splitName(fullName: string): { firstName: string; lastName: string } {
	const [firstName = '', ...rest] = fullName.split(' ');
	return { firstName, lastName: rest.join(' ') || 'Owner' };
}

export interface FoundingOwnerFields {
	practiceName?: string;
	staffName?: string;
	workState?: string;
	/** The zone this Practice's calendar days are worked out in (#1166).
	 * Every spec that does not care states Eastern, which is what the
	 * column defaulted to before a person could state one. */
	timezone?: string;
	/** A Practice's first Engagement needs a verified address (#4319), so
	 * she has one unless the spec is about not having one. */
	isEmailVerified?: boolean;
}

export interface SeededFoundingOwner {
	email: string;
	password: string;
	idToken: string;
	localId: string;
	practiceId: string;
	staffId: string;
}

/**
 * Provisions a Practice's founding Owner: an Identity Platform account,
 * then POST /api/staff/signup with it. Returns the raw (unenrolled)
 * idToken, the one a new Owner has. auth.ts's signIn turns it into a
 * session that enters her Practice (#1531); a caller that drives one of
 * the acts that need a second factor, or the mfa-required switch, signs
 * in through mfa.ts's signInEnrolled instead.
 */
export async function seedFoundingOwner(
	request: APIRequestContext,
	fields: FoundingOwnerFields = {}
): Promise<SeededFoundingOwner> {
	const {
		practiceName = 'Riverside Doulas',
		staffName = 'Jamie Owner',
		workState = 'NY',
		timezone = 'America/New_York',
		isEmailVerified = true
	} = fields;
	const email = uniqueEmail('staff');

	const signUp = await request.post(
		`${EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key`,
		{ data: { email, password: FOUNDING_OWNER_PASSWORD, returnSecureToken: true } }
	);
	expect(signUp.ok(), `owner signUp failed: ${signUp.status()} ${await signUp.text()}`).toBe(true);
	const { idToken, localId } = await readJson<{ idToken: string; localId: string }>(signUp);

	// retryPastRateLimit (rateLimit.ts) for why a repeated batch needs it
	// here at all (#1138).
	const signup = await retryPastRateLimit(() =>
		request.post(bffUrl('POST /api/staff/signup', {}), {
			headers: { Authorization: `Bearer ${idToken}` },
			data: { practiceName, ...splitName(staffName), workState, timezone }
		})
	);
	const signupBody = await signup.text();
	expect(signup.ok(), `staff signup failed: ${signup.status()} ${signupBody}`).toBe(true);
	const { practiceId, staffId } = parseJson<{ practiceId: string; staffId: string }>(signupBody);
	if (isEmailVerified) await verifyEmail(request, localId);

	return { email, password: FOUNDING_OWNER_PASSWORD, idToken, localId, practiceId, staffId };
}

/**
 * POSTs an invited person's acceptance and hands the raw response back --
 * the caller reads the body, the session cookie, or both, since the three
 * fixtures that accept an invitation through the API each want a
 * different part of it.
 *
 * A helper at all so the retryPastRateLimit wrapping lives in one place:
 * this route is fronted by the same rules as signup, so a batch repeated
 * often enough reaches its ceiling too (#1138).
 */
export function acceptStaffInvite(
	request: APIRequestContext,
	idToken: string,
	fields: { inviteToken: string; name: string; workState?: string }
) {
	const { inviteToken, name, workState = 'NY' } = fields;
	return retryPastRateLimit(() =>
		request.post(bffUrl('POST /api/staff/accept-invite', {}), {
			headers: { Authorization: `Bearer ${idToken}` },
			data: { inviteToken, ...splitName(name), workState }
		})
	);
}

export interface SeededNoPracticeAccount {
	email: string;
	password: string;
	headers: { Cookie: string };
	// The Identity Platform account id, for mfa.ts's verifyEmail: this
	// account's address is unverified, and `mfa/enroll` shows its verify-first
	// step rather than the QR code until it is (#1504).
	localId: string;
}

/**
 * Provisions an Identity Platform account and exchanges its ID token for
 * a session via auth.ts's signIn -- without ever calling
 * POST /api/staff/signup in between, unlike seedFoundingOwner above. The
 * resulting session is authenticated but resolves to no staff row: the
 * state `/no-practice` (#745) exists for, and which #749's accessibility
 * scan needs a fixture for, distinct from holding no session at all.
 *
 * The password comes back too (#1240): `mfa/enroll`'s own step one asks
 * for it again, through the Firebase JS SDK, once a caller reaches past
 * step one into step two -- so this account does sign in through a form
 * after all, just not the app's own `/login` one.
 */
export async function seedAccountWithNoPractice(request: APIRequestContext): Promise<SeededNoPracticeAccount> {
	const email = uniqueEmail('no-practice');

	// No constant shared with FOUNDING_OWNER_PASSWORD: reusing that name
	// here would name this account after a role it never holds. The value
	// only has to satisfy accounts:signUp and the password re-auth on
	// mfa/enroll's own step one.
	const password = STAFF_PASSWORD;
	const signUp = await request.post(
		`${EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key`,
		{ data: { email, password, returnSecureToken: true } }
	);
	expect(signUp.ok(), `no-practice account signUp failed: ${signUp.status()} ${await signUp.text()}`).toBe(true);
	const { idToken, localId } = await readJson<{ idToken: string; localId: string }>(signUp);

	const headers = await signIn(request, API_URL, idToken);

	return { email, password, headers, localId };
}
