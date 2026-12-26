import { page as testPage, userEvent } from 'vitest/browser';
import type { Component } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { PHONE_REFUSAL } from '#lib/contactDetails.js';
import type { SessionInfo } from '#lib/landing.js';
import type { OwnNpiCheck } from '#lib/ownNpiCheck.js';
import { jsonResponse } from '#lib/testResponse.js';
import { forgetTypedForms, keepTyped } from '#lib/typedForms.js';
import { session } from './page.fixture.js';
import type { ChangeForm } from './changeForm.js';
import CredentialsForm from './CredentialsForm.svelte';
import EmailForm from './EmailForm.svelte';
import NameForm from './NameForm.svelte';
import PhoneForm from './PhoneForm.svelte';
import WorkStateForm from './WorkStateForm.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { getMultiFactorResolver, signInWithEmailAndPassword, signOut } from '#testing/firebaseMock.js';
import { question } from '#testing/question.js';

/*
 * The forms that change one of Your account's facts, each on its own. What
 * opens them, and what a row says once they are done, is the page's spec.
 */
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'));
vi.mock('#lib/firebase.js', () => import('#testing/firebaseMock.js'));

const globalFetch = vi.hoisted(() => vi.fn());
const onSaved = vi.fn();
const onCancel = vi.fn();

const SERVICE = 'There is a problem with the service. Try again in a few minutes.';

beforeEach(() => {
	for (const mock of [apiFetchWithSession, globalFetch, onSaved, onCancel, signInWithEmailAndPassword, signOut, getMultiFactorResolver])
		mock.mockReset();
	vi.stubGlobal('fetch', globalFetch);
	signInWithEmailAndPassword.mockResolvedValue({ user: { getIdToken: vi.fn().mockResolvedValue('id-token') } });
	signOut.mockResolvedValue(undefined);
	forgetTypedForms();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

async function open(form: Component<ChangeForm>, change: Partial<SessionInfo> = {}, answer: Response | Error = jsonResponse({})) {
	apiFetchWithSession.mockImplementation(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)));
	await render(form, { session: { ...session, ...change }, onSaved, onCancel });
}

const press = (name: string) => testPage.getByRole('button', { name, exact: true }).click();
const put = (body: unknown) => ({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const alert = () => testPage.getByRole('alert').first();

const firstName = () => testPage.getByLabelText('First name');
const lastName = () => testPage.getByLabelText('Last name');
const phoneField = () => testPage.getByLabelText('Phone number');
const emailField = () => testPage.getByLabelText('New email address');
const state = () => question('Which state do you work from?');
const npi = () => testPage.getByLabelText('NPI', { exact: true });
const certification = () => testPage.getByLabelText('Certification');
const goOn = () => testPage.getByRole('button', { name: 'Go on with this NPI' });

async function giveEmail(address: string, button = 'Save') {
	await emailField().fill(address);
	await testPage.getByLabelText('Password').fill('correct horse');
	await press(button);
}

describe('every form', () => {
	it.each([
		['name', NameForm],
		['phone number', PhoneForm],
		['email address', EmailForm],
		['work state', WorkStateForm],
		['credentials', CredentialsForm]
	])('leaves the %s as it is on Cancel', async (_name, form) => {
		await open(form);

		await press('Cancel');

		expect(onCancel).toHaveBeenCalledOnce();
		expect(onSaved).not.toHaveBeenCalled();
	});

	it.each([
		['name', NameForm],
		['phone number', PhoneForm],
		['work state', WorkStateForm],
		['credentials', CredentialsForm]
	])('says so where a save of the %s never reached the service', async (_name, form) => {
		await open(form, {}, new Error('The network dropped'));

		await press('Save');

		await expect.element(alert()).toHaveTextContent(SERVICE);
		expect(onSaved).not.toHaveBeenCalled();
	});
});

describe('the name (#1537)', () => {
	it('starts from the name held, and sends both names with no staff id', async () => {
		await open(NameForm, {}, jsonResponse({ firstName: 'Mary Anne', lastName: 'Smith' }));
		await expect.element(firstName()).toHaveValue(session.firstName);
		await expect.element(lastName()).toHaveValue(session.lastName);

		await firstName().fill('Mary Anne');
		await lastName().fill('Smith');
		await userEvent.keyboard('{Enter}');

		await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith({ firstName: 'Mary Anne', lastName: 'Smith' }));
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/staff/name', put({ firstName: 'Mary Anne', lastName: 'Smith' }));
	});

	it('refuses each empty name on its own, without calling the service', async () => {
		await open(NameForm);

		await firstName().fill('');
		await press('Save');
		await expect.element(testPage.getByRole('link', { name: 'Enter your first name' })).toBeVisible();
		expect(testPage.getByText('Enter your last name').elements()).toHaveLength(0);

		await firstName().fill('Anne-Marie');
		await lastName().fill('');
		await press('Save');
		await expect.element(testPage.getByRole('link', { name: 'Enter your last name' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it("shows the service's own words when the save is refused", async () => {
		await open(NameForm, {}, jsonResponse('Enter your first name and last name', 400));

		await press('Save');

		await expect.element(alert()).toHaveTextContent('Enter your first name and last name');
	});
});

describe('the phone number (#2937)', () => {
	it('starts from the number the way the app shows one, and sends what is typed', async () => {
		await open(PhoneForm, {}, jsonResponse({ phone: '+15855550199' }));
		await expect.element(phoneField()).toHaveValue('(585) 555-0142');

		await phoneField().fill('585 555 0199');
		await press('Save');

		await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith({ phone: '+15855550199' }, undefined));
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/staff/phone', put({ phone: '585 555 0199' }));
	});

	it('takes the number away with an empty field', async () => {
		await open(PhoneForm, {}, jsonResponse({ phone: '' }));

		await phoneField().fill('');
		await press('Save');

		await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith({ phone: '' }, 'Removed'));
	});

	it('refuses a number it cannot read without sending it', async () => {
		await open(PhoneForm);

		await phoneField().fill('call me');
		await press('Save');

		await expect.element(testPage.getByRole('link', { name: PHONE_REFUSAL })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('puts a refusal from the service on the field', async () => {
		await open(PhoneForm, {}, jsonResponse({ code: 'invalid_argument', message: 'no', details: { phone: PHONE_REFUSAL } }, 400));

		await press('Save');

		await expect.element(testPage.getByRole('link', { name: PHONE_REFUSAL })).toBeVisible();
	});
});

describe('the email address (#1650)', () => {
	const NEW_EMAIL = 'maya@example.test';

	it.each([
		['', 'Enter your new email address'],
		['maya', 'Enter an email address in the correct format, like name@example.com'],
		[session.email.toUpperCase(), 'Enter an email address that is different from your current one']
	])('refuses "%s" on the field, before anyone signs in again', async (address, message) => {
		await open(EmailForm);

		await giveEmail(address);

		await expect.element(emailField()).toHaveAccessibleDescription(new RegExp(message));
		expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
	});

	it('gives back the address typed before a reload', async () => {
		keepTyped(`form:${location.pathname}:account-email`, NEW_EMAIL);

		await open(EmailForm);

		await expect.element(emailField()).toHaveValue(NEW_EMAIL);
	});

	it('sends the address with a fresh sign-in', async () => {
		globalFetch.mockResolvedValue(new Response(undefined, { status: 204 }));
		await open(EmailForm);

		await giveEmail(` ${NEW_EMAIL} `);

		await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith({ email: NEW_EMAIL }, 'Link sent'));
		expect(signInWithEmailAndPassword).toHaveBeenCalledWith({}, session.email, 'correct horse');
		expect(globalFetch).toHaveBeenCalledWith(
			'/api/staff/email',
			expect.objectContaining({
				method: 'PUT',
				headers: { 'Content-Type': 'application/json', Authorization: 'Bearer id-token' },
				body: JSON.stringify({ newEmail: NEW_EMAIL })
			})
		);
	});

	it('asks for a code next where two-factor authentication is on', async () => {
		signInWithEmailAndPassword.mockRejectedValue({ code: 'auth/multi-factor-auth-required' });
		getMultiFactorResolver.mockReturnValue({ hints: [{ uid: 'enrollment-1' }], resolveSignIn: vi.fn() });
		await open(EmailForm, { secondFactor: true });

		await giveEmail(NEW_EMAIL, 'Continue');

		await expect.element(testPage.getByLabelText('Authenticator app code')).toBeVisible();
		await expect.element(emailField()).not.toBeInTheDocument();
	});

	it('says on the field that another account has the address', async () => {
		const inUse = 'This email address already has an account. Enter a different one.';
		globalFetch.mockResolvedValue(jsonResponse({ code: 'CONFLICT', message: inUse, details: { newEmail: inUse } }, 409));
		await open(EmailForm);

		await giveEmail(NEW_EMAIL);

		await expect.element(emailField()).toHaveAccessibleDescription(new RegExp(inUse));
		await expect.element(emailField()).toHaveValue(NEW_EMAIL);
		expect(onSaved).not.toHaveBeenCalled();
	});

	it('shows any other refusal under the form', async () => {
		globalFetch.mockResolvedValue(jsonResponse('Sign in again before you do this', 401));
		await open(EmailForm);

		await giveEmail(NEW_EMAIL);

		await expect.element(alert()).toHaveTextContent('Sign in again before you do this');
	});
});

describe('where you work (#437)', () => {
	const SAVED_AT = '2027-03-14T10:00:00Z';

	it('starts from the state reported, and sends the code for the one chosen', async () => {
		await open(WorkStateForm, {}, jsonResponse({ workState: 'NJ', workStateReportedAt: SAVED_AT }));
		await expect.poll(() => state().value()).toBe('New York');

		await state().choose('New Jersey');
		await press('Save');

		await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith({ workState: 'NJ', workStateReportedAt: SAVED_AT }));
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/staff/work-state', put({ workState: 'NJ' }));
	});

	// "Yes, still New York, as of today" is the only sign of how old the answer is.
	it('sends the same state again rather than treating it as nothing to do', async () => {
		await open(WorkStateForm, {}, jsonResponse({ workState: 'NY', workStateReportedAt: SAVED_AT }));

		await press('Save');

		await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith({ workState: 'NY', workStateReportedAt: SAVED_AT }));
	});

	it('refuses an empty choice, without calling the service', async () => {
		await open(WorkStateForm, { workState: '' });

		await press('Save');

		await expect.element(testPage.getByRole('link', { name: 'Choose the state you work from' })).toBeVisible();
		await expect.element(testPage.getByRole('searchbox', { name: 'Find a state' })).toHaveAccessibleDescription('Choose the state you work from');
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it("shows the service's own words when the save is refused", async () => {
		await open(WorkStateForm, {}, jsonResponse('Select the state you work in', 400));

		await press('Save');

		await expect.element(alert()).toHaveTextContent('Select the state you work in');
	});
});

describe('the NPI and certification (#3389)', () => {
	const DIFFERS = "The NPI Registry's entry for this NPI differs from yours";
	const check: OwnNpiCheck = {
		id: 'check-1',
		npi: '1234567893',
		name: 'Maya Chen',
		status: 'active',
		nameDiffers: true,
		kindDiffers: true,
		registryName: 'ROOTED BIRTH LLC',
		registryKind: 'NPI-2'
	};

	async function openHeld(checkResponse = jsonResponse(check)) {
		await open(CredentialsForm);
		apiFetchWithSession.mockImplementation((path: string) =>
			Promise.resolve(path === '/api/staff/npi-check' ? checkResponse : jsonResponse({ code: 'failed_precondition', message: DIFFERS }, 409))
		);
		await press('Save');
	}

	it('starts from what is held, says what no NPI means, and sends both', async () => {
		await open(CredentialsForm, {}, jsonResponse({ npi: '1245319599', certification: 'CD(DONA)', npiStatus: 'active' }));
		await expect.element(npi()).toHaveValue(session.npi);
		await expect.element(certification()).toHaveValue(session.certification);
		await expect.element(npi()).toHaveAccessibleDescription(/an insurer is likely to refuse a Superbill/);

		await npi().fill('1245319599');
		await certification().fill('CD(DONA)');
		await press('Save');

		await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith({ npi: '1245319599', certification: 'CD(DONA)' }, undefined));
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/staff/credentials', put({ npi: '1245319599', certification: 'CD(DONA)' }));
	});

	it('shows an entry that differs beside your own name, and saves once you go on with it', async () => {
		await openHeld();
		const notice = testPage.getByRole('status').filter({ hasText: 'NPI listed under another name, for an organization' });
		await expect.element(notice).toHaveFocus();
		await expect.element(notice).toHaveTextContent(/ROOTED BIRTH LLC.*Maya Chen.*Organization/);
		expect(onSaved).not.toHaveBeenCalled();

		apiFetchWithSession.mockResolvedValue(jsonResponse({ npi: '1234567893', certification: '', npiStatus: 'active' }));
		await goOn().click();

		await vi.waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
		expect(apiFetchWithSession).toHaveBeenLastCalledWith(
			'/api/staff/credentials',
			put({ npi: '1234567893', certification: session.certification, goOnWithNpiCheckId: 'check-1' })
		);
	});

	it('takes the entry away once another NPI is typed', async () => {
		await openHeld();
		await expect.element(goOn()).toBeVisible();

		await npi().fill('1245319599');

		await expect.element(goOn()).not.toBeInTheDocument();
	});

	it('says what the save was refused for when the entry cannot be read', async () => {
		await openHeld(jsonResponse({ code: 'not_found', message: 'x' }, 404));

		await expect.element(testPage.getByText(DIFFERS).first()).toBeVisible();
	});

	it("shows the service's refusal on the NPI field", async () => {
		const refusal = 'Check each digit of your NPI and try again';
		await open(CredentialsForm, {}, jsonResponse({ code: 'invalid_argument', message: 'x', details: { npi: refusal } }, 400));

		await press('Save');

		await expect.element(testPage.getByRole('link', { name: refusal })).toBeVisible();
	});
});
