import { expect, test, type APIRequestContext } from '../../app/e2e/playwrightTest';
import { EMULATOR_URL, enrollPhoneFactor, randomPhoneNumber } from '../../app/e2e/mfa';
import { bffUrl } from '../../app/e2e/bffUrl';
import { OPS_URL } from '../../app/e2e/ports';
import { OPS_TENANT_ID, SEEDED_OPERATOR, seedOperatorRow } from '../../app/e2e/stack';
import { routeRequest } from '../src/lib/bffRoute.js';
import { parseJson, readJson } from '../src/lib/readJson.js';

/*
 * #2469: the vendored Auth emulator signs in to a tenant, which local ops
 * stands on (ADR-0062). What it showed, so nobody derives it again:
 *
 * - A tenant written to by an id it does not yet have is made with that
 *   id, so the stack fixes the id (stack.ts's OPS_TENANT_ID).
 * - A tenant made over REST starts with MFA off, and phone enrollment in
 *   it is refused until its mfaConfig names PHONE_SMS. The emulator has
 *   no TOTP, in a tenant as outside one.
 * - mfaConfig MANDATORY does not refuse an unenrolled sign-in: the token
 *   is issued with no second factor. Refusing it is doula-ops's job.
 * - A tenant's verification codes are listed under the tenant only.
 * - A tenant login cannot sign in without the tenant id.
 */

function opsUrl(route: 'GET /api/session' | 'POST /api/session' | 'POST /api/session/step-up'): string {
	return `${OPS_URL}${routeRequest(route)[0]}`;
}

type Tokens = { idToken: string; localId: string; mfaPendingCredential?: string; mfaInfo?: unknown[] };

function claimsOf(idToken: string): { firebase: Record<string, unknown> } {
	return parseJson(Buffer.from(idToken.split('.', 3).slice(1, 2).join(''), 'base64url').toString('utf8'));
}

async function signInWithPassword(
	request: APIRequestContext,
	body: Record<string, unknown>
): Promise<Tokens & { error?: { message: string } }> {
	const response = await request.post(
		`${EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-key`,
		{ data: { returnSecureToken: true, ...body } }
	);
	return readJson(response);
}

test('The seeded operator login signs in to the operator tenant and is challenged for its emulator phone factor', async ({
	request
}) => {
	const signedIn = await signInWithPassword(request, {
		email: SEEDED_OPERATOR.email,
		password: SEEDED_OPERATOR.password,
		tenantId: OPS_TENANT_ID
	});

	expect(signedIn.idToken).toBeUndefined();
	expect(signedIn.mfaPendingCredential).toBeTruthy();
	expect(signedIn.mfaInfo).toHaveLength(1);
});

test('An operator login cannot sign in outside its tenant', async ({ request }) => {
	const signedIn = await signInWithPassword(request, {
		email: SEEDED_OPERATOR.email,
		password: SEEDED_OPERATOR.password
	});

	expect(signedIn.error?.message).toBe('EMAIL_NOT_FOUND');
});

async function newOperatorLogin(request: APIRequestContext): Promise<Tokens> {
	const email = `operator-${crypto.randomUUID()}@doula-cloud.invalid`;
	const created = await request.post(
		`${EMULATOR_URL}/identitytoolkit.googleapis.com/v1/projects/doula-cloud/tenants/${OPS_TENANT_ID}/accounts`,
		{
			headers: { Authorization: 'Bearer owner' },
			data: { email, password: 'operator-spec-password', displayName: 'Spec Operator', emailVerified: true }
		}
	);
	expect(created.ok()).toBe(true);
	const signedIn = await signInWithPassword(request, {
		email,
		password: 'operator-spec-password',
		tenantId: OPS_TENANT_ID
	});
	seedOperatorRow(signedIn.localId, 'Spec Operator', email);
	return signedIn;
}

function exchange(request: APIRequestContext, idToken: string) {
	return request.post(opsUrl('POST /api/session'), { headers: { Authorization: `Bearer ${idToken}` } });
}

test('A login in the operator tenant enrolls the emulator factor, and its token carries both', async ({
	request
}) => {
	const signedIn = await newOperatorLogin(request);

	const enrolled = await enrollPhoneFactor(request, signedIn.idToken, randomPhoneNumber(), OPS_TENANT_ID);

	const { firebase } = claimsOf(enrolled.idToken);
	expect(firebase.tenant).toBe(OPS_TENANT_ID);
	expect(firebase.sign_in_second_factor).toBe('phone');
});

test('doula-ops mints a session from an operator token that passed the emulator factor', async ({ request }) => {
	const signedIn = await newOperatorLogin(request);
	const enrolled = await enrollPhoneFactor(request, signedIn.idToken, randomPhoneNumber(), OPS_TENANT_ID);

	const response = await exchange(request, enrolled.idToken);

	expect(response.status()).toBe(200);
	expect(await response.json()).toEqual({
		name: 'Spec Operator',
		email: expect.stringContaining('@doula-cloud.invalid'),
		hasPasskey: false
	});
	// The cookie is Secure, which an API request context over http keeps
	// to itself, so it is sent back by hand.
	const cookie = (response.headers()['set-cookie'] ?? '').split(';', 1).join('');
	const session = await request.get(opsUrl('GET /api/session'), { headers: { Cookie: cookie } });
	expect(session.status()).toBe(200);
});

test('doula-ops sends an operator token with no second factor to enroll', async ({ request }) => {
	const signedIn = await newOperatorLogin(request);

	const response = await exchange(request, signedIn.idToken);

	expect(response.status()).toBe(403);
	const refusal = await readJson<{ code: string }>(response);
	expect(refusal.code).toBe('MFA_REQUIRED');
});

test('doula-ops refuses a Staff token, second factor and all', async ({ request }) => {
	const email = `staff-${crypto.randomUUID()}@doula-cloud.invalid`;
	const signUp = await request.post(`${EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key`, {
		data: { email, password: 'staff-spec-password', returnSecureToken: true }
	});
	const { idToken, localId } = await readJson<{ idToken: string; localId: string }>(signUp);
	await request.post(`${EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:update`, {
		headers: { Authorization: 'Bearer owner' },
		data: { localId, emailVerified: true }
	});
	const enrolled = await enrollPhoneFactor(request, idToken);

	const response = await exchange(request, enrolled.idToken);

	expect(response.status()).toBe(401);
	const refusal = await readJson<{ code: string }>(response);
	expect(refusal.code).toBe('UNAUTHORIZED');
});

test('#2470: doula-api refuses an operator token, second factor and all', async ({ request }) => {
	const signedIn = await newOperatorLogin(request);
	const enrolled = await enrollPhoneFactor(request, signedIn.idToken, randomPhoneNumber(), OPS_TENANT_ID);

	const response = await request.post(bffUrl('POST /api/session', {}), {
		headers: { Authorization: `Bearer ${enrolled.idToken}` }
	});

	// The emulator refuses this at verify, before the tenant check runs, so
	// this proves the outcome; api/'s operatortoken specs prove the check.
	expect(response.status()).toBe(401);
	const refusal = await readJson<{ code: string }>(response);
	expect(refusal.code).toBe('UNAUTHORIZED');
	expect(response.headers()['set-cookie']).toBeUndefined();
});

async function operatorSession(request: APIRequestContext): Promise<{ idToken: string; cookie: string }> {
	const signedIn = await newOperatorLogin(request);
	const enrolled = await enrollPhoneFactor(request, signedIn.idToken, randomPhoneNumber(), OPS_TENANT_ID);
	const response = await exchange(request, enrolled.idToken);
	expect(response.status()).toBe(200);
	return { idToken: enrolled.idToken, cookie: (response.headers()['set-cookie'] ?? '').split(';', 1).join('') };
}

test("#2471: doula-ops steps a session up on a sign-in just now by the session's own operator", async ({
	request
}) => {
	const { idToken, cookie } = await operatorSession(request);

	const response = await request.post(opsUrl('POST /api/session/step-up'), {
		headers: { Cookie: cookie, Authorization: `Bearer ${idToken}` }
	});

	expect(response.status()).toBe(204);
});

test('#2471: doula-ops refuses a step-up with no fresh sign-in, or with another operator', async ({ request }) => {
	const mine = await operatorSession(request);
	const theirs = await operatorSession(request);

	const none = await request.post(opsUrl('POST /api/session/step-up'), { headers: { Cookie: mine.cookie } });
	const other = await request.post(opsUrl('POST /api/session/step-up'), {
		headers: { Cookie: mine.cookie, Authorization: `Bearer ${theirs.idToken}` }
	});

	expect(none.status()).toBe(401);
	const refusal = await readJson<{ code: string }>(none);
	expect(refusal.code).toBe('UNAUTHORIZED');
	expect(other.status()).toBe(401);
});
