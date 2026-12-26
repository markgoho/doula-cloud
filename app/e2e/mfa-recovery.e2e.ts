import { readJson } from '#lib/readJson.js';
import { defined } from '../src/testing/defined';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { bffUrl } from './bffUrl';
import { API_URL } from './ports';
import { readStaffInviteToken } from './stack';
import { drainUntilMailArrives, readMailbox } from './outboxMail';
import { enterPractice, signIn } from './auth';
import { EMULATOR_URL, enrollSecondFactor, signInEnrolled, verifyEmail } from './mfa';
import { seedFoundingOwner, uniqueEmail, STAFF_PASSWORD } from './staffSignup';
import { STUB_TOTP_CODE, stubTotpFactor } from './totpStub';
import { findAnswer } from './typeToFind';

// The subject mfarecoverymail's Compose gives the vouched code. Named
// once because both claims below are about it: that the Owner received
// it, and that the locked-out doula did not.
const RECOVERY_SUBJECT = 'DoulaCloud: account recovery code';

/*
 * #615's recovery path, walked as the two people who actually walk it
 * (#694): an Owner vouching for a doula whose phone is gone, and that
 * doula spending the code the Owner reads out to her.
 *
 * ## The one step this spec cannot walk in the browser, and why
 *
 * **A successful spend cannot complete.** It is an emulator gap, named
 * here rather than quietly worked around -- see the second block comment
 * below, and [#1128](https://github.com/markgoho/doula-cloud/issues/1128).
 *
 * The Owner's step-up re-authentication used to be a second such gap:
 * the emulator implements MFA for PHONE_SMS only, so the vouch POST was
 * sent by hand with a freshly minted emulator token rather than by
 * pressing "Send the code". #1132 closed that. e2e/totpStub.ts relabels
 * the emulator's own second factor at the browser's network boundary, so
 * the button is pressed here and the whole step-up -- password, code
 * field, and the token it hands the vouch -- is the product's own.
 *
 * What is walked in the browser is everything the screens themselves own:
 * the Owner reaching the vouch screen from the roster and being told
 * where the code lands before she asks for it, the mail arriving at her
 * address and at nobody else's, and the spend screen -- reachable signed
 * out, from the sign-in screen, answering a wrong code and an unknown
 * address with one sentence.
 */
test('An Owner vouches for a locked-out doula, and the code reaches her and nobody else', async ({
	page,
	request,
	context
}) => {
	const doulaEmail = uniqueEmail('doula');
	const doulaName = 'Robin Doula';
	const password = STAFF_PASSWORD;

	// Fixture setup, not the seam under test (#207).
	const {
		email: ownerEmail,
		password: ownerPassword,
		idToken: ownerIdToken,
		localId: ownerUID,
		practiceId
	} = await seedFoundingOwner(request, {
		practiceName: 'Riverside Doulas',
		staffName: 'Jamie Owner'
	});

	await verifyEmail(request, ownerUID);
	const ownerHeaders = await signIn(request, API_URL, await enrollSecondFactor(request, ownerIdToken));

	// #1132: what lets the step-up below be pressed through rather than
	// posted by hand. Installed before the first navigation, since the
	// screens it stands behind can be reached from any of them.
	await stubTotpFactor(page, request);
	await enterPractice(context, page, ownerHeaders, practiceId);

	// A second Staff member to vouch *for*: the roster action does not
	// exist without one, and an Owner vouching for herself is not the act
	// this screen is about.
	const doulaStaffId = await inviteAndAcceptDoula();

	// #4180: until the doula holds a second factor there is nothing to
	// recover, so the page offers no code. The Access heading is the
	// Owner's last section, drawn once the member has loaded.
	const doulaPage = `/practices/${practiceId}/staff/${doulaStaffId}`;
	await enterPractice(context, page, ownerHeaders, practiceId);
	const [recovery] = await Promise.all([
		page.waitForResponse((response) => response.url().endsWith(`${doulaPage}/mfa-recovery`)),
		page.goto(doulaPage)
	]);
	expect(await readJson<{ hasSecondFactor: boolean }>(recovery)).toEqual({ hasSecondFactor: false });
	await expect(page.getByRole('heading', { name: 'Access' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Send a recovery code' })).toHaveCount(0);

	const doulaSignIn = await request.post(
		`${EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-key`,
		{ data: { email: doulaEmail, password, returnSecureToken: true } }
	);
	const doula = await readJson<{ idToken: string; localId: string }>(doulaSignIn);
	await signInEnrolled(request, doula.idToken, doula.localId);

	// The Owner's way in is the roster, so that is where this starts.
	await enterPractice(context, page, ownerHeaders, practiceId);
	await page.goto(`/practices/${practiceId}/staff`);
	// The name is the row's one link (#2041), and the way in to vouching
	// is on that Staff member's own page. By href, since two people can
	// share a name; DataTable draws the row twice, once per tree, so the
	// visible copy is the one clicked.
	await page.locator(`a[href$="/staff/${doulaStaffId}"]`).filter({ visible: true }).first().click();
	await expect(page.getByRole('heading', { level: 1, name: doulaName })).toBeVisible();
	await page.getByRole('link', { name: 'Send a recovery code' }).click();

	await expect(page.getByRole('heading', { name: `Help ${doulaName} sign in again` })).toBeVisible();
	// #615's AC, and the misreading the screen exists to prevent: the code
	// goes to the Owner, and she has to know that before she asks for it.
	await expect(page.getByText(`It doesn't go to ${doulaName}`)).toBeVisible();
	// The address in the sentence, not the one in the shell's avatar menu,
	// which is present on every Staff screen and hidden until it is opened.
	await expect(page.getByText(`emails it to you, at ${ownerEmail}`)).toBeVisible();

	await page.getByRole('button', { name: 'Send a recovery code' }).click();
	await expect(page.getByText(`The code comes to you, at ${ownerEmail}.`)).toBeVisible();
	// The step-up is a real screen and is now pressed through as such:
	// her password, then the code her authenticator app shows, then the
	// same button again. The token the vouch travels on is the one that
	// step-up mints, not one this spec minted for it.
	await page.getByLabel('Password').fill(ownerPassword);
	// "Continue" on the password step, because for anyone holding a second
	// factor -- which is everyone this prompt is shown to -- pressing it
	// raises the code challenge rather than sending anything. Only the
	// code step's button says what the act is.
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.getByLabel('Authenticator app code').fill(STUB_TOTP_CODE);
	await page.getByRole('button', { name: 'Send the code' }).click();

	await expect(page.getByText(`We've sent a recovery code to ${ownerEmail}.`)).toBeVisible();

	// Nothing fires by itself locally (#762): deployed this is reached by
	// ADR-0013's nudge and by process-outbox-drain (#481).
	//
	// Drained until *this* Owner's code has arrived, not once (#1141):
	// outboxMail.ts writes out why one drain and one read cannot mean
	// "my row was processed".
	const message = await drainUntilMailArrives(
		request,
		'process-mfa-recovery-outbox',
		ownerEmail,
		RECOVERY_SUBJECT
	);

	// It arrives at the Owner's address, never the doula's -- asserted
	// both ways, because "went to the right person" and "did not go to the
	// wrong one" are two different claims. After the Owner's copy has
	// landed, so the negative claim is made at the moment the code exists
	// rather than before it was ever sent; and about the recovery mail
	// alone, because the doula's inbox legitimately holds the invitation
	// she accepted above.
	const doulaInbox = await readMailbox(request, doulaEmail);
	expect(
		doulaInbox.filter((mail) => mail.subject === RECOVERY_SUBJECT),
		'the recovery code was mailed to the locked-out doula'
	).toEqual([]);

	// The subject is not re-asserted here: the wait above is *for* a
	// message carrying it, so a copy of that claim below could only ever
	// pass.
	const code = /Recovery code: (\S+)/.exec(message.text)?.[1];
	expect(code, `no code in the recovery mail:\n${message.text}`).toBeTruthy();

	/*
	 * The doula's half, and the reason it starts by throwing the session
	 * away: she is locked out. She holds no session, and spending a code
	 * mints her none either -- Identity Platform challenges the second
	 * factor on every sign-in while one exists, so the factor has to go
	 * before a sign-in can succeed.
	 *
	 * A wrong code rather than the one that just arrived, and that is the
	 * *second* emulator gap this spec has to route around rather than a
	 * shortcut. A successful spend ends in
	 * authn.FirebaseVerifier.ClearSecondFactors, whose Admin SDK call
	 * always marshals `mfa.enrollments` as JSON null (the SDK's own
	 * validateAndFormatMfaSettings leaves the slice nil however it is
	 * called); the emulator's schema refuses null for a repeated field
	 * with "must be array". Production accepts the same body and clears
	 * the factor --
	 * [#1128](https://github.com/markgoho/doula-cloud/issues/1128) probed
	 * it against the real doula-cloud project on 2026-09-10 -- so the
	 * shipped call is right as written and the only thing that would make
	 * the emulator accept it is rewriting a live credential call for the
	 * emulator's sake. The success path therefore stays unwalkable here.
	 * See the second named limitation in mfa.ts. What *is* walked is
	 * everything this screen owns: reachable signed out, from the sign-in
	 * screen, posting the shape the endpoint reads, and rendering the one
	 * sentence #168 allows.
	 */
	await context.clearCookies();
	await page.goto('/login');
	await page.getByRole('link', { name: 'Use a recovery code' }).click();

	await expect(page.getByRole('heading', { name: 'Use a recovery code' })).toBeVisible();
	await page.getByLabel('Email address').fill(doulaEmail);
	await page.getByLabel('Recovery code').fill('00000000');
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByText("That code didn't work").first()).toBeVisible();

	// The same sentence for an address the service has never heard of --
	// #168's whole point, and the one thing a screen can get wrong by
	// being helpful.
	await page.getByLabel('Email address').fill(uniqueEmail('nobody'));
	await page.getByLabel('Recovery code').fill(code!);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByText("That code didn't work").first()).toBeVisible();

	/**
	 * Invites a doula through the real invite screen and accepts through
	 * the real accept screen, returning her staff id off the roster. The
	 * fixture rather than the seam (#207), but walked rather than seeded
	 * because there is no seeding helper for a second Staff member and the
	 * two screens are already covered elsewhere.
	 */
	async function inviteAndAcceptDoula(): Promise<string> {
		await page.goto(`/practices/${practiceId}/invite`);
		await page.getByLabel('Email address').fill(doulaEmail);
		await page.getByRole('checkbox', { name: 'Doula' }).check();
		await page.getByRole('radio', { name: 'Employee' }).check();
		const [inviteResponse] = await Promise.all([
			page.waitForResponse(
				(response) =>
					response.url().endsWith('/staff/invitations') && response.request().method() === 'POST'
			),
			page.getByRole('button', { name: 'Send invite' }).click()
		]);
		expect(inviteResponse.ok(), `invite send failed: ${inviteResponse.status()}`).toBe(true);
		const { invitationId } = await readJson<{ invitationId: string }>(inviteResponse);

		// readStaffInviteToken throws, naming both places it looked, when the
		// token is in neither -- so there is nothing left here to assert.
		const token = await readStaffInviteToken(request, invitationId);

		await page.goto(`/accept-invite#token=${token}`);
		const [doulaFirstName, ...doulaLastName] = doulaName.split(' ');
		await page.getByLabel('First name').fill(defined(doulaFirstName));
		await page.getByLabel('Last name').fill(doulaLastName.join(' '));
		await findAnswer(page, 'Find a state', 'New York');
		await page.getByLabel('Create a password').fill(password);
		await page.getByRole('button', { name: 'Accept invite' }).click();
		await expect(page).toHaveURL(new RegExp(`/practices/${practiceId}$`));

		return readDoulaStaffId(request, ownerHeaders, practiceId, doulaEmail);
	}
});

/**
 * Reads one Staff member's id off the roster the Owner can already see --
 * the vouch path needs it, and the screen this spec drives gets it from
 * the same place.
 */
async function readDoulaStaffId(
	request: APIRequestContext,
	headers: { Cookie: string },
	practiceId: string,
	email: string
): Promise<string> {
	const roster = await request.get(bffUrl('GET /api/practices/{practiceId}/staff', { practiceId }), { headers });
	expect(roster.ok(), `reading the roster failed: ${roster.status()}`).toBe(true);
	const { members } = await readJson<{ members: { email: string; staffId: string }[] }>(roster);
	const member = members.find((entry) => entry.email === email);
	if (!member) {
		throw new Error(`no roster entry for ${email}`);
	}
	return member.staffId;
}
