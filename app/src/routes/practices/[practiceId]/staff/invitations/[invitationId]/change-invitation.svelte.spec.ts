import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import { captureLanding } from '#lib/testOutcome.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './+page.svelte';
import { toPageState, type RouteVariant } from '../../../../../routeFixture.js';
import { roster } from '../../page.fixture.js';
import { asAdmin, asAdminOnAnOwners, fixture, invitation, ownersInvitation } from './page.fixture.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

interface Options {
	variant?: RouteVariant;
	saveResponse?: Response;
	invitations?: (typeof invitation)[];
}

async function setup({ variant, saveResponse, invitations = [invitation] }: Options = {}) {
	Object.assign(pageState, toPageState({ ...fixture, ...variant }));
	apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) =>
		Promise.resolve(
			init?.method === 'PATCH'
				? (saveResponse ?? jsonResponse({}))
				: jsonResponse({ ...roster, invitations: { items: invitations, hasMore: false } })
		)
	);
	await render(Page, {});
}

function saved(): { path: string; body: unknown } | undefined {
	const call = apiFetchWithSession.mock.calls.find((each: unknown[]) => (each[1] as RequestInit | undefined)?.method === 'PATCH');
	return call ? { path: call[0], body: JSON.parse(bodyText(call[1])) } : undefined;
}

const openOffers = {
	code: 'OFFER_STILL_OPEN',
	message: 'Withdraw the open Offers before you take away the Doula role.',
	details: { roles: 'Withdraw the open Offers before you take away the Doula role' },
	conflict: {
		offers: [
			{ offerId: 'offer-1', engagementId: 'engagement-1', engagementKind: 'birth', clientName: 'Millie Boyd' },
			{ offerId: 'offer-2', engagementId: 'engagement-2', engagementKind: 'postpartum', clientName: 'Dana Pruitt' }
		]
	}
};

async function expectOpenOffers(firstRoleId: string) {
	await expect.element(testPage.getByRole('link', { name: openOffers.details.roles })).toHaveAttribute('href', `#${firstRoleId}`);
	await expect.element(testPage.getByRole('alert').filter({ hasText: openOffers.details.roles }).last()).toBeVisible();
	await expect
		.element(testPage.getByRole('link', { name: 'Millie Boyd, Birth' }))
		.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1#offers');
	await expect
		.element(testPage.getByRole('link', { name: 'Dana Pruitt, Postpartum' }))
		.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-2#offers');
	expect(goto).not.toHaveBeenCalled();
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
});

describe('changing a pending invitation', () => {
	it('opens on what the invitation offers, names its address, and goes back to Staff', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Change invitation' })).toBeVisible();
		await expect.element(testPage.getByText(invitation.address)).toBeVisible();
		await expect.element(testPage.getByRole('checkbox', { name: 'Doula' })).toBeChecked();
		await expect.element(testPage.getByRole('checkbox', { name: 'Admin' })).not.toBeChecked();
		await expect.element(testPage.getByRole('radio', { name: 'Contractor' })).toBeChecked();
		await expect.element(testPage.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/practices/practice-1/staff');
	});

	it('saves both halves and says what the invitation is now on the Staff page', async () => {
		await setup();
		const landing = captureLanding(goto);

		await testPage.getByRole('checkbox', { name: 'Admin' }).click();
		await testPage.getByRole('radio', { name: 'Employee' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await vi.waitFor(() => expect(landing.href).toBe('/practices/practice-1/staff'));
		expect(saved()).toEqual({
			path: `/api/practices/practice-1/staff/invitations/${invitation.invitationId}/membership`,
			body: { roles: ['admin', 'doula'], employmentType: 'employee' }
		});
		expect(landing.message).toBe(`The invitation to ${invitation.address} is now Admin, Doula, Employee.`);
	});

	it('refuses an empty set of roles before it asks the server', async () => {
		await setup();

		await testPage.getByRole('checkbox', { name: 'Doula' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByRole('link', { name: 'Select at least one role' })).toBeVisible();
		expect(saved()).toBeUndefined();
	});

	it('says so when the invitation was accepted while the form was open', async () => {
		const message = 'This invitation has been accepted, so you cannot change it.';
		await setup({ saveResponse: jsonResponse({ code: 'FAILED_PRECONDITION', message }, 409) });

		await testPage.getByRole('checkbox', { name: 'Admin' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByText(message)).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('links each open Offer beside the roles when they hold the Doula role', async () => {
		await setup({ saveResponse: jsonResponse(openOffers, 409) });

		await testPage.getByRole('checkbox', { name: 'Admin' }).click();
		await testPage.getByRole('checkbox', { name: 'Doula' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expectOpenOffers('invitation-roles-owner');
	});

	it.each([
		['is no longer pending', [], 'This invitation has been accepted or revoked, so you cannot change it.'],
		['has expired', [{ ...invitation, expired: true }], 'This invitation has expired, so you cannot change it.']
	])('offers no form when the invitation %s', async (_, invitations, message) => {
		await setup({ invitations });

		await expect.element(testPage.getByText(message)).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Save' }).elements()).toHaveLength(0);
	});

	it('lets an Admin change it, with every role but Owner to give', async () => {
		await setup({ variant: asAdmin });
		const landing = captureLanding(goto);

		await testPage.getByRole('checkbox', { name: 'Admin' }).click();
		expect(testPage.getByRole('checkbox', { name: 'Owner' }).elements()).toHaveLength(0);
		await testPage.getByRole('button', { name: 'Save' }).click();

		await vi.waitFor(() => expect(landing.href).toBe('/practices/practice-1/staff'));
		expect(saved()?.body).toEqual({ roles: ['admin', 'doula'], employmentType: 'contractor' });
	});

	it("tells an Admin who can change an Owner's invitation, and offers no form", async () => {
		await setup({ variant: asAdminOnAnOwners, invitations: [ownersInvitation] });

		await expect
			.element(testPage.getByText("Only a Practice owner can change an owner's invitation. Ask an owner of this Practice to do it."))
			.toBeVisible();
		expect(testPage.getByRole('checkbox').elements()).toHaveLength(0);
		expect(testPage.getByRole('button', { name: 'Save' }).elements()).toHaveLength(0);
	});

	it('tells a Doula who can change it, and reads nothing', async () => {
		await setup({ variant: { ...asAdmin, pageData: { session: { roles: ['doula'] } } } });

		await expect.element(testPage.getByText('Only a Practice owner or admin can change an invitation.', { exact: false })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Save' }).elements()).toHaveLength(0);
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});
