import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { forgetTypedForms, keepTyped, typed } from '#lib/typedForms.js';
import { jsonResponse } from '#lib/testResponse.js';
import { resetAccountSession } from '../../session.svelte.js';
import { session } from '../page.fixture.js';
import Page from './+page.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { signInWithEmailAndPassword, signOut } from '#testing/firebaseMock.js';

/*
 * Changing the account's own email address (#1650): the address, then the
 * password, then back to Your account saying where the link went.
 */
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'));
vi.mock('#lib/firebase.js', () => import('#testing/firebaseMock.js'));

const gotoWithOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ gotoWithOutcome, takeOutcome: vi.fn() }));

const globalFetch = vi.hoisted(() => vi.fn());

const NEW_EMAIL = 'maya@example.test';

beforeEach(() => {
	for (const mock of [apiFetchWithSession, gotoWithOutcome, globalFetch, signInWithEmailAndPassword, signOut]) mock.mockReset();
	vi.stubGlobal('fetch', globalFetch);
	apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse(session)));
	signInWithEmailAndPassword.mockResolvedValue({ user: { getIdToken: vi.fn().mockResolvedValue('id-token') } });
	signOut.mockResolvedValue(undefined);
	resetAccountSession();
	forgetTypedForms();
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const field = () => testPage.getByLabelText('What is your new email address?');
const passwordHeading = () => testPage.getByRole('heading', { level: 1, name: 'Confirm your password' });

async function giveAddress(address: string) {
	await render(Page, {});
	await field().fill(address);
	await testPage.getByRole('button', { name: 'Continue' }).click();
}

async function givePassword() {
	await expect.element(passwordHeading()).toBeVisible();
	await testPage.getByLabelText('Password').fill('correct horse');
	await testPage.getByRole('button', { name: 'Continue' }).click();
}

describe('the email address question', () => {
	it.each([
		['', 'Enter your new email address'],
		['maya', 'Enter an email address in the correct format, like name@example.com'],
		[session.email.toUpperCase(), 'Enter an email address that is different from your current one']
	])('refuses "%s" on the field', async (address, message) => {
		await giveAddress(address);

		await expect.element(testPage.getByRole('link', { name: message })).toBeVisible();
		await expect.element(field()).toHaveAttribute('aria-invalid', 'true');
		expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
	});

	it('gives back the address typed before a reload, and keeps it while the password is asked for', async () => {
		const form = `form:${location.pathname}:account-email`;
		keepTyped(form, NEW_EMAIL);

		await render(Page, {});
		await expect.element(field()).toHaveValue(NEW_EMAIL);
		await testPage.getByRole('button', { name: 'Continue' }).click();

		await expect.element(passwordHeading()).toBeVisible();
		expect(typed(form)).toBe(NEW_EMAIL);
	});

	it('says so when the account cannot be read', async () => {
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse('No account at a Practice matches this sign-in', 404)));

		await giveAddress(NEW_EMAIL);

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('No account at a Practice matches this sign-in');
	});

	it('asks for the password, then sends the address with a fresh sign-in and says where the link went', async () => {
		globalFetch.mockResolvedValue(new Response(undefined, { status: 204 }));
		await giveAddress(` ${NEW_EMAIL} `);
		await expect.element(passwordHeading()).toHaveFocus();
		expect(globalFetch).not.toHaveBeenCalled();

		await givePassword();

		await vi.waitFor(() =>
			expect(gotoWithOutcome).toHaveBeenCalledWith(
				'/account',
				`Your email address is now ${NEW_EMAIL}. We've sent a link there. Open it to verify the address.`
			)
		);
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

	it('comes back to the field when another account has the address', async () => {
		const inUse = 'This email address already has an account. Enter a different one.';
		globalFetch.mockResolvedValue(jsonResponse({ code: 'CONFLICT', message: inUse, details: { newEmail: inUse } }, 409));
		await giveAddress(NEW_EMAIL);

		await givePassword();

		await expect.element(testPage.getByRole('link', { name: inUse })).toBeVisible();
		await expect.element(field()).toHaveValue(NEW_EMAIL);
		expect(gotoWithOutcome).not.toHaveBeenCalled();
	});

	it('keeps any other refusal on the password step', async () => {
		globalFetch.mockResolvedValue(jsonResponse('Sign in again before you do this', 401));
		await giveAddress(NEW_EMAIL);

		await givePassword();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('Sign in again before you do this');
		await expect.element(passwordHeading()).toBeVisible();
	});

	it('goes back to the address on Cancel', async () => {
		await giveAddress(NEW_EMAIL);
		await expect.element(passwordHeading()).toBeVisible();

		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(field()).toHaveValue(NEW_EMAIL);
	});
});
