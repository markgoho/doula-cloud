import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import { captureLanding } from '#lib/testOutcome.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import RolesPage from './roles/+page.svelte';
import EmploymentTypePage from './employment-type/+page.svelte';
import { toPageState, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import { asAdmin as rolesAsAdmin, fixture as rolesFixture } from './roles/page.fixture.js';
import { asAdmin as employmentAsAdmin, fixture as employmentFixture } from './employment-type/page.fixture.js';
import { roster } from '../page.fixture.js';
import { goto, pageState } from '#testing/routePage.js';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The roles and employment type question pages (#2041), one spec for
 * both: they are one component, `MembershipQuestion`, asked two ways.
 * The page, the session and the roster are each page's own fixture.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const owner = defined(roster.members[0]);
const contractor = defined(roster.members[1]);

function onContractor(variant: RouteVariant): RouteVariant {
	return { ...variant, params: { practiceId: 'practice-1', staffId: contractor.staffId } };
}

function asDoula(variant: RouteVariant): RouteVariant {
	return { ...variant, pageData: { session: { roles: ['doula'] } } };
}

interface Options {
	fixture: RouteFixture;
	variant?: RouteVariant;
	saveResponse?: Response;
	rosterResponse?: Response;
}

async function setup({ fixture, variant, saveResponse, rosterResponse }: Options) {
	Object.assign(pageState, toPageState(variant ? { ...fixture, ...variant } : fixture));
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (init?.method === 'PATCH') return Promise.resolve(saveResponse ?? jsonResponse({}));
		return Promise.resolve(rosterResponse ?? fixture.respond!(path));
	});
	await render(fixture === rolesFixture ? RolesPage : EmploymentTypePage, {});
}

// The body of the one PATCH sent, parsed.
function savedMembership(): unknown {
	const call = apiFetchWithSession.mock.calls.find((each: unknown[]) => (each[1] as RequestInit | undefined)?.method === 'PATCH');
	return call ? JSON.parse(bodyText(call[1])) : undefined;
}

function expectNoQuestion() {
	expect(testPage.getByRole('checkbox').elements()).toHaveLength(0);
	expect(testPage.getByRole('button', { name: 'Save' }).elements()).toHaveLength(0);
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

describe('the roles question', () => {
	it('asks the question as the page heading, opens on the stored roles, and goes back to the person', async () => {
		await setup({ fixture: rolesFixture });

		await expect.element(testPage.getByRole('heading', { level: 1, name: `Which roles does ${owner.name} have?` })).toBeVisible();
		await expect.element(testPage.getByRole('checkbox', { name: 'Owner' })).toBeChecked();
		await expect.element(testPage.getByRole('checkbox', { name: 'Admin' })).toBeChecked();
		await expect.element(testPage.getByRole('checkbox', { name: 'Doula' })).not.toBeChecked();
		await expect
			.element(testPage.getByRole('link', { name: 'Back' }))
			.toHaveAttribute('href', `/practices/practice-1/staff/${owner.staffId}`);
	});

	it('saves the roles with the employment type as it stands, and says what changed on the way back', async () => {
		await setup({ fixture: rolesFixture });
		const landing = captureLanding(goto);

		await testPage.getByRole('checkbox', { name: 'Doula' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await vi.waitFor(() => expect(landing.href).toBe(`/practices/practice-1/staff/${owner.staffId}`));
		expect(savedMembership()).toEqual({ roles: ['owner', 'admin', 'doula'], employmentType: 'employee' });
		expect(landing.message).toBe(`${owner.name}'s roles are now Owner, Admin, Doula.`);
	});

	it('refuses an empty set before it asks the server, and says so at the group', async () => {
		await setup({ fixture: rolesFixture });

		await testPage.getByRole('checkbox', { name: 'Owner' }).click();
		await testPage.getByRole('checkbox', { name: 'Admin' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByRole('link', { name: 'Select at least one role' })).toBeVisible();
		await expect.element(testPage.getByRole('alert').filter({ hasText: 'Select at least one role' }).last()).toBeVisible();
		expect(savedMembership()).toBeUndefined();
	});

	it("shows the server's refusal and stays on the question", async () => {
		await setup({
			fixture: rolesFixture,
			saveResponse: jsonResponse({ code: 'FAILED_PRECONDITION', message: 'a practice must keep at least one Owner' }, 409)
		});

		await testPage.getByRole('checkbox', { name: 'Owner' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByText('a practice must keep at least one Owner')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('links each open Offer beside the question when they hold the Doula role', async () => {
		await setup({ fixture: rolesFixture, variant: onContractor({ name: 'on a contractor' }), saveResponse: jsonResponse(openOffers, 409) });

		await testPage.getByRole('checkbox', { name: 'Admin' }).click();
		await testPage.getByRole('checkbox', { name: 'Doula' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expectOpenOffers('membership-roles-owner');
	});

	it("lets an Admin change another member's roles, with every role but Owner to give", async () => {
		await setup({ fixture: rolesFixture, variant: onContractor(rolesAsAdmin) });
		const landing = captureLanding(goto);

		await testPage.getByRole('button', { name: 'Save' }).click();
		await expect
			.element(testPage.getByRole('link', { name: 'Select at least one role' }))
			.toHaveAttribute('href', '#membership-roles-admin');
		expect(testPage.getByRole('checkbox', { name: 'Owner' }).elements()).toHaveLength(0);
		await testPage.getByRole('checkbox', { name: 'Admin' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await vi.waitFor(() => expect(landing.href).toBe(`/practices/practice-1/staff/${contractor.staffId}`));
		expect(savedMembership()).toEqual({ roles: ['admin'], employmentType: 'contractor' });
	});

	it("tells an Admin who can change an Owner's roles, and offers no control", async () => {
		await setup({ fixture: rolesFixture, variant: rolesAsAdmin });

		await expect
			.element(testPage.getByText("Only a Practice owner can change an owner's roles. Ask an owner of this Practice to do it."))
			.toBeVisible();
		expectNoQuestion();
	});

	it('tells a Doula who can change roles, and reads nothing', async () => {
		await setup({ fixture: rolesFixture, variant: asDoula(rolesAsAdmin) });

		await expect.element(testPage.getByText('Only a Practice owner or admin can change roles.', { exact: false })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('says when the person is not on the roster', async () => {
		await setup({ fixture: rolesFixture, rosterResponse: jsonResponse({ ...roster, members: [] }) });

		await expect.element(testPage.getByText('That Staff member is not on this practice roster.')).toBeVisible();
	});
});

describe('the employment type question', () => {
	it('opens on the stored answer, and saves the new one with the roles as they stand', async () => {
		await setup({ fixture: employmentFixture });
		const landing = captureLanding(goto);

		await expect
			.element(testPage.getByRole('heading', { level: 1, name: `Is ${owner.name} an employee or a contractor?` }))
			.toBeVisible();
		await expect.element(testPage.getByRole('radio', { name: 'Employee' })).toBeChecked();
		await testPage.getByRole('radio', { name: 'Contractor' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await vi.waitFor(() => expect(landing.href).toBe(`/practices/practice-1/staff/${owner.staffId}`));
		expect(savedMembership()).toEqual({ roles: ['owner', 'admin'], employmentType: 'contractor' });
		expect(landing.message).toBe(`${owner.name}'s employment type is now Contractor.`);
	});

	it('lets an Admin answer it about another member, and not about an Owner', async () => {
		await setup({ fixture: employmentFixture, variant: onContractor(employmentAsAdmin) });
		await expect.element(testPage.getByRole('radio', { name: 'Contractor' })).toBeChecked();

		await setup({ fixture: employmentFixture, variant: employmentAsAdmin });
		await expect.element(testPage.getByText("Only a Practice owner can change an owner's employment type.", { exact: false })).toBeVisible();
	});
});
