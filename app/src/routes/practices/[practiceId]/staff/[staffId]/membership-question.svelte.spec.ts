import { page as testPage } from 'vitest/browser';
import type { Component } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import { captureLanding } from '#lib/testOutcome.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { toPageState, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import { asAdmin as rolesAsAdmin, fixture as rolesFixture } from './roles/page.fixture.js';
import { asAdmin as employmentAsAdmin, fixture as employmentFixture } from './employment-type/page.fixture.js';
import { colorRoster, doula, fixture as colorFixture, picked } from './color/page.fixture.js';
import { roster } from '../page.fixture.js';
import { expectOpenOffersRefusal, openOffers } from '../openOffers.fixture.js';
import { goto, pageState } from '#testing/routePage.js';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The roles, employment type and color question pages (#2041, #4589), one
 * spec for the three: they are one component, `MembershipQuestion`.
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
		if (init?.method === 'PATCH' || init?.method === 'PUT') return Promise.resolve(saveResponse ?? jsonResponse({}));
		return Promise.resolve(rosterResponse ?? fixture.respond!(path));
	});
	await render(fixture.component as Component, {});
}

// The body of the one save sent, parsed.
function savedMembership(method = 'PATCH'): unknown {
	const call = apiFetchWithSession.mock.calls.find((each: unknown[]) => (each[1] as RequestInit | undefined)?.method === method);
	return call ? JSON.parse(bodyText(call[1])) : undefined;
}

function expectNoQuestion() {
	expect(testPage.getByRole('checkbox').elements()).toHaveLength(0);
	expect(testPage.getByRole('button', { name: 'Save' }).elements()).toHaveLength(0);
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
		expect(landing.message).toBe(`${owner.name}'s roles are now Owner, Admin and Doula.`);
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
			saveResponse: jsonResponse({ code: 'FAILED_PRECONDITION', message: 'A Practice has to keep at least one Owner' }, 409)
		});

		await testPage.getByRole('checkbox', { name: 'Owner' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByText('A Practice has to keep at least one Owner')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('links each open Offer beside the question when they hold the Doula role', async () => {
		await setup({ fixture: rolesFixture, variant: onContractor({ name: 'on a contractor' }), saveResponse: jsonResponse(openOffers, 409) });

		await expectOpenOffersRefusal('membership-roles-owner');
		expect(goto).not.toHaveBeenCalled();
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

		await expect.element(testPage.getByText("That Staff member isn't on this practice roster.")).toBeVisible();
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

describe('the color question', () => {
	it('opens on Automatic, and says who has each color, picked or automatic', async () => {
		await setup({ fixture: colorFixture });

		await expect.element(testPage.getByRole('heading', { level: 1, name: `Choose a color for ${doula.name}` })).toBeVisible();
		await expect.element(testPage.getByRole('radio', { name: 'Automatic' })).toBeChecked();
		expect(testPage.getByRole('radio').elements()).toHaveLength(15);
		await expect.element(testPage.getByRole('radio', { name: 'Plum' })).toHaveAccessibleDescription(`Used by ${picked.name}`);
		expect(testPage.getByText(doula.name).elements()).toHaveLength(1);
	});

	it('saves a color another Doula already has, and says so on the way back', async () => {
		await setup({ fixture: colorFixture });
		const landing = captureLanding(goto);

		await testPage.getByRole('radio', { name: 'Plum' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await vi.waitFor(() => expect(landing.href).toBe(`/practices/practice-1/staff/${doula.staffId}`));
		expect(savedMembership('PUT')).toEqual({ color: 'plum' });
		expect(landing.message).toBe(`${doula.name}'s color is now Plum.`);
	});

	it('puts a color back to automatic', async () => {
		await setup({ fixture: colorFixture, variant: { name: 'on a picked color', params: { practiceId: 'practice-1', staffId: picked.staffId } } });
		const landing = captureLanding(goto);

		await expect.element(testPage.getByRole('radio', { name: 'Plum' })).toBeChecked();
		await testPage.getByRole('radio', { name: 'Automatic' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await vi.waitFor(() => expect(landing.message).toBe(`${picked.name}'s color is now Automatic.`));
		expect(savedMembership('PUT')).toEqual({ color: '' });
	});

	it("lets an Admin pick an Owner's color, where the Owner is a Doula", async () => {
		const members = colorRoster.members.map((member) => (member.staffId === doula.staffId ? { ...member, roles: ['owner', 'doula'] } : member));
		await setup({
			fixture: colorFixture,
			variant: { ...rolesAsAdmin, params: { practiceId: 'practice-1', staffId: doula.staffId } },
			rosterResponse: jsonResponse({ ...colorRoster, members })
		});

		await expect.element(testPage.getByRole('radio', { name: 'Automatic' })).toBeChecked();
	});

	it("shows the server's refusal and stays on the question", async () => {
		await setup({ fixture: colorFixture, saveResponse: jsonResponse({ code: 'FAILED_PRECONDITION', message: 'Only a Doula has a color' }, 409) });

		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByText('Only a Doula has a color')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('asks nothing about a Staff member who is no Doula', async () => {
		await setup({ fixture: colorFixture, variant: onContractor({ name: 'on a Staff member with no roles' }) });

		await expect.element(testPage.getByText('Only a Doula has a color.')).toBeVisible();
		expect(testPage.getByRole('radio').elements()).toHaveLength(0);
	});

	it('tells a Doula who can change a color', async () => {
		await setup({ fixture: colorFixture, variant: asDoula(rolesAsAdmin) });

		await expect.element(testPage.getByText('Only a Practice owner or admin can change color.', { exact: false })).toBeVisible();
	});
});
