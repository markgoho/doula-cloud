import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { fixture, impact as fixtureImpact } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

/*
 * The `page` this route reads comes from its own fixture (#596), so the
 * params this spec installs and the params the continuum sweep installs
 * are one description.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

interface SetupOptions {
	roles?: string[];
	impact?: { required: boolean; billing?: boolean; withoutSecondFactor: number };
	impactOk?: boolean;
	putResponse?: () => Response;
	secondFactor?: boolean;
}

/*
 * One setup per test. It returns `puts` -- every body/headers pair the
 * screen sent to the PUT -- because "did she confirm, and what did she
 * ask for?" is the behavior this screen exists to produce. The Membership
 * (roles) comes off page.data.session (#835), set here rather than fetched.
 */
async function setup({
	roles = ['owner'],
	impact = fixtureImpact,
	impactOk = true,
	putResponse,
	secondFactor = true
}: SetupOptions = {}) {
	pageState.data = {
		session: {
			practiceId: 'practice-1',
			practiceName: 'Riverside Doula Collective',
			roles,
			isContractor: false,
			secondFactor
		}
	};
	const puts: { body: Record<string, unknown>; headers: Record<string, string> }[] = [];
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (init?.method === 'PUT') {
			puts.push({
				body: JSON.parse(bodyText(init)) as Record<string, unknown>,
				headers: init.headers as Record<string, string>
			});
			return Promise.resolve(putResponse ? putResponse() : jsonResponse(undefined, 204));
		}
		return Promise.resolve(jsonResponse(impact, impactOk ? 200 : 500));
	});
	await render(Page, {});
	return { puts };
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('MFA settings screen', () => {
	it("shows the switch's current state, the affected count, and a button to require it for an Owner", async () => {
		await setup();

		await expect.element(testPage.getByText('Optional for every Staff member')).toBeVisible();
		// #2046: a status is a summary row, key then value, and the count
		// is a row of its own.
		await expect.element(testPage.getByRole('term').filter({ hasText: 'Status' }).first()).toBeVisible();
		await expect
			.element(testPage.getByRole('term').filter({ hasText: 'Staff without two-factor authentication' }))
			.toBeVisible();
		await expect.element(testPage.getByRole('definition').filter({ hasText: /^6$/ })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Require two-factor authentication' })).toBeVisible();
	});

	it('hides the setting entirely from a non-Owner, and never asks the Owner-only endpoint for it', async () => {
		await setup({ roles: ['doula'] });

		await expect
			.element(testPage.getByText('Only a Practice Owner can view or change this setting.'))
			.toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Require two-factor authentication' })).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(expect.stringContaining('/mfa-required/impact'));
	});

	it('shows the count in the confirmation before requiring MFA for all Staff, then confirms with X-Confirmed', async () => {
		const { puts } = await setup();

		await testPage.getByRole('button', { name: 'Require two-factor authentication' }).click();
		const dialog = testPage.getByRole('dialog', { name: 'Require two-factor authentication for every Staff member' });
		await expect
			.element(
				dialog.getByText(
					'6 Staff members have no two-factor authentication yet, and will not be able to sign in to this Practice without one.'
				)
			)
			.toBeVisible();

		await dialog.getByRole('button', { name: 'Require two-factor authentication' }).click();

		expect(puts).toEqual([
			{ body: { required: true }, headers: { 'Content-Type': 'application/json', 'X-Confirmed': 'true' } }
		]);
		await expect
			.element(testPage.getByText('Every Staff member must now sign in with two-factor authentication.'))
			.toBeVisible();
	});

	it('tells her nobody will be signed out when every Staff member already has a second factor', async () => {
		await setup({ impact: { required: false, withoutSecondFactor: 0 } });

		await testPage.getByRole('button', { name: 'Require two-factor authentication' }).click();
		const dialog = testPage.getByRole('dialog', { name: 'Require two-factor authentication for every Staff member' });
		await expect
			.element(dialog.getByText('Every Staff member already has two-factor authentication set up, so nobody will be signed out.'))
			.toBeVisible();
	});

	it('uses singular wording for one affected Staff member', async () => {
		await setup({ impact: { required: false, withoutSecondFactor: 1 } });

		await expect.element(testPage.getByRole('definition').filter({ hasText: /^1$/ })).toBeVisible();

		await testPage.getByRole('button', { name: 'Require two-factor authentication' }).click();
		const dialog = testPage.getByRole('dialog', { name: 'Require two-factor authentication for every Staff member' });
		await expect
			.element(
				dialog.getByText(
					'1 Staff member has no two-factor authentication yet, and will not be able to sign in to this Practice without one.'
				)
			)
			.toBeVisible();
	});

	it('shows an error and leaves the switch off when the confirmed request is refused', async () => {
		const { puts } = await setup({
			putResponse: () => jsonResponse({ message: 'this action requires confirmation' }, 400)
		});

		await testPage.getByRole('button', { name: 'Require two-factor authentication' }).click();
		const dialog = testPage.getByRole('dialog', { name: 'Require two-factor authentication for every Staff member' });
		await dialog.getByRole('button', { name: 'Require two-factor authentication' }).click();

		expect(puts).toHaveLength(1);
		// #804: ConfirmDialog stays open on the rejection and renders this
		// inside itself, so the dialog is where the error now lives.
		await expect.element(dialog).toBeVisible();
		await expect.element(dialog.getByText('this action requires confirmation')).toBeVisible();
		await expect.element(testPage.getByText('Optional for every Staff member')).toBeVisible();
	});

	it('shows a Practice that has sent a transaction as mandatory automatically, with no switch to turn off', async () => {
		await setup({ impact: { required: true, billing: true, withoutSecondFactor: 2 } });

		await expect.element(testPage.getByText('Mandatory for every Staff member')).toBeVisible();
		await expect
			.element(testPage.getByText('This Practice has sent an eligibility check or claim'))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Stop requiring two-factor authentication' }))
			.not.toBeInTheDocument();
		await expect
			.element(testPage.getByRole('button', { name: 'Require two-factor authentication' }))
			.not.toBeInTheDocument();
	});

	it('stops requiring MFA for all Staff immediately, with no confirmation step', async () => {
		const { puts } = await setup({ impact: { required: true, withoutSecondFactor: 2 } });

		await expect.element(testPage.getByText('Mandatory for every Staff member')).toBeVisible();
		await testPage.getByRole('button', { name: 'Stop requiring two-factor authentication' }).click();

		expect(puts).toEqual([
			{ body: { required: false }, headers: { 'Content-Type': 'application/json', 'X-Confirmed': 'true' } }
		]);
		await expect
			.element(testPage.getByText('Staff without two-factor authentication can sign in without it again.'))
			.toBeVisible();
	});

	// The save went through; only the re-read after it failed. That
	// re-read wrote the page's own load error, which replaced the page,
	// the success notice with it.
	it('keeps the page and the success notice when the re-read after a save fails', async () => {
		let reads = 0;
		apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => {
			if (init?.method === 'PUT') return Promise.resolve(jsonResponse(undefined, 204));
			reads += 1;
			return Promise.resolve(
				reads === 1 ? jsonResponse({ required: true, withoutSecondFactor: 2 }) : jsonResponse({ message: 'Down' }, 503)
			);
		});
		pageState.data = {
			session: { practiceId: 'practice-1', practiceName: 'Riverside', roles: ['owner'], isContractor: false, secondFactor: true }
		};
		await render(Page, {});

		await testPage.getByRole('button', { name: 'Stop requiring two-factor authentication' }).click();

		await expect
			.element(testPage.getByText('Staff without two-factor authentication can sign in without it again.'))
			.toBeVisible();
		await expect.element(testPage.getByRole('alert')).toBeVisible();
		await expect.element(testPage.getByRole('term').filter({ hasText: 'Staff without two-factor authentication' })).toBeVisible();
	});

	it('shows a load error when the impact endpoint cannot be read', async () => {
		await setup({ impactOk: false });

		await expect.element(testPage.getByText('There is a problem with the service. Try again in a few minutes.')).toBeVisible();
	});

	// #1532: turning the switch on needs a second factor of her own. She is
	// told so before she tries, with the way to set one up, and enrollment
	// brings her back here.
	it('tells an Owner with no second factor that requiring it needs one, in place of the button', async () => {
		await setup({ secondFactor: false });

		await expect
			.element(
				testPage.getByText(
					'You need two-factor authentication yourself before you can require it for every Staff member.'
				)
			)
			.toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Require two-factor authentication' })).not.toBeInTheDocument();
		await expect
			.element(testPage.getByRole('link', { name: 'Set up two-factor authentication' }))
			.toHaveAttribute('href', `/mfa/enroll?returnTo=${encodeURIComponent(pageState.url.pathname)}`);
	});
});
