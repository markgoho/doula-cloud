import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toApiResponder } from '../../routeFixture.js';
import { fixture } from './page.fixture.js';
import { apiFetch } from '#testing/apiMock.js';

/*
 * #745: the screen for a live session that resolves to no Practice --
 * a signup that half-landed, or a Staff member whose last Membership was
 * removed. It replaces `no matching staff account`, which named an
 * internal lookup and offered nothing to do about it.
 */

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('#lib/pushRegistration.js', () => ({ unregisterPushSubscription: vi.fn() }));

const signOutTo = vi.hoisted(() => vi.fn());
vi.mock('#lib/signOutTo.js', () => ({ signOutTo }));

beforeEach(() => {
	for (const mock of [goto, apiFetch, signOutTo]) mock.mockReset();
	apiFetch.mockImplementation(toApiResponder(fixture));
});

async function setup() {
	await render(Page, {});
}

describe('the no-Practice landing screen', () => {
	it('names the state and offers both ways on from it', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('heading', { name: 'Your account is not part of a Practice' }))
			.toBeVisible();
		const setUp = testPage.getByRole('link', { name: 'Set up a Practice' });
		await expect.element(setUp).toBeVisible();
		expect(setUp.element()).toHaveAttribute('href', '/signup');
		await expect.element(testPage.getByText('Wait for an invitation', { exact: false })).toBeVisible();
	});

	it('says a deleted Practice brings a person here, and leads to the account they still have', async () => {
		await setup();

		await expect.element(testPage.getByText('when your last Practice removed you, or when it was deleted.', { exact: false })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Your account' })).toHaveAttribute('href', '/account');
	});

	// She holds a live session that leads nowhere, so the door out of it
	// has to be on the screen that says so.
	it('lets her sign out from here', async () => {
		signOutTo.mockResolvedValue({ ok: true });
		await setup();

		await testPage.getByRole('button', { name: 'Sign out' }).click();

		expect(signOutTo).toHaveBeenCalledWith('/(signed-out)/login');
	});

	it('keeps her here, told so, when sign-out does not go through', async () => {
		signOutTo.mockResolvedValue({ ok: false, message: 'Sign-out failed.' });
		await setup();

		await testPage.getByRole('button', { name: 'Sign out' }).click();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('Sign-out failed.');
	});

	it('sends a visitor with no session at all to the login screen instead', async () => {
		apiFetch.mockResolvedValue(jsonResponse('missing credential', 401));

		await setup();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/login'));
	});

	// A stale tab, or a bookmark kept after an invitation was accepted.
	// The claim this screen makes is no longer true of her, so it does not
	// make it: `/` owns where a person with a Practice lands.
	it('sends a visitor who does have a Practice back to the landing decision', async () => {
		apiFetch.mockResolvedValue(
			jsonResponse({
				memberships: [{ practiceId: 'practice-1', practiceName: 'Riverside Doulas', roles: ['owner'] }]
			})
		);

		await setup();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/'));
	});

	it('stays put when the probe cannot be made at all', async () => {
		apiFetch.mockRejectedValue(new Error('offline'));

		await setup();

		await expect
			.element(testPage.getByRole('heading', { name: 'Your account is not part of a Practice' }))
			.toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});
});
