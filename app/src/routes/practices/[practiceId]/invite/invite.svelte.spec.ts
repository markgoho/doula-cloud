import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toPageState, type RouteVariant } from '../../../routeFixture.js';
import { asAdmin, asDoula, fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

/*
 * The `page` this route reads comes from its own fixture (#596), so what
 * this spec renders and what the continuum sweep measures are one
 * description. `vi.mock` is hoisted above every import, so `pageState` is
 * declared empty and filled from the fixture once the imports have run --
 * the route reads `page.params.practiceId` inside its own functions
 * rather than at module scope, so the later write is seen. Same
 * installation, through the same `toPageState`, as
 * `route-continuum.svelte.spec.ts`.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

interface SetupOptions {
	variant?: RouteVariant;
	response?: Response;
	rejectWith?: Error;
}

async function setup({ variant, response, rejectWith }: SetupOptions = {}) {
	Object.assign(pageState, toPageState({ ...fixture, ...variant }));
	if (rejectWith) {
		apiFetchWithSession.mockRejectedValue(rejectWith);
	} else {
		apiFetchWithSession.mockResolvedValue(response ?? jsonResponse({ invitationId: 'invitation-1' }));
	}
	return render(Page, {});
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

interface Answers {
	role?: string;
	employmentType?: string;
}

// The form opens with nothing chosen (#1912), so a send that should go
// through answers both questions the way an Owner would. Leaving one out
// is how a test asks for that refusal.
async function fillAndSubmit(email: string, { role = 'Doula', employmentType = 'Employee' }: Answers = {}) {
	await testPage.getByLabelText('Email address').fill(email);
	if (role) await testPage.getByRole('checkbox', { name: role }).click();
	if (employmentType) await testPage.getByRole('radio', { name: employmentType }).click();
	await testPage.getByRole('button', { name: 'Send invite' }).click();
}

describe('invite a Staff member screen', () => {
	// #4250: an Admin invites a Doula or an Admin, and only an Owner an Owner.
	it('lets an Admin invite, with every role but Owner to give', async () => {
		await setup({ variant: asAdmin });

		await expect.element(testPage.getByRole('checkbox', { name: 'Admin' })).toBeVisible();
		await expect.element(testPage.getByRole('checkbox', { name: 'Doula' })).toBeVisible();
		expect(testPage.getByRole('checkbox', { name: 'Owner' }).elements()).toHaveLength(0);
		await fillAndSubmit('lena@example.com', { role: 'Admin' });

		await expect
			.element(testPage.getByText('An email with a link to join is on its way to lena@example.com.'))
			.toBeVisible();
	});

	it("sends an Admin's missing-role error to the first role offered", async () => {
		await setup({ variant: asAdmin });

		await fillAndSubmit('lena@example.com', { role: '' });

		await expect
			.element(testPage.getByRole('link', { name: 'Select at least one role' }))
			.toHaveAttribute('href', '#invite-roles-admin');
	});

	it('links the open Offer beside the roles when the address was invited as a Doula and holds one', async () => {
		const refusal = 'Withdraw the open Offer before you take away the Doula role';
		await setup({
			response: jsonResponse(
				{
					code: 'OFFER_STILL_OPEN',
					message: `${refusal}.`,
					details: { roles: refusal },
					conflict: { offers: [{ offerId: 'offer-1', engagementId: 'engagement-1', engagementKind: 'birth', clientName: 'Millie Boyd' }] }
				},
				409
			)
		});

		await fillAndSubmit('lena@example.com', { role: 'Admin' });

		await expect.element(testPage.getByRole('link', { name: refusal })).toHaveAttribute('href', '#invite-roles-owner');
		await expect
			.element(testPage.getByRole('link', { name: 'Millie Boyd, Birth' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1#offers');
	});

	it('tells a Doula who can invite, with a way back to Staff and no form', async () => {
		const { container } = await setup({ variant: asDoula });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Invite a Staff member' })).toBeVisible();
		await expect
			.element(testPage.getByText('Only a Practice owner or admin can invite a Staff member. Ask an owner or admin of this Practice to do it.'))
			.toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/practices/practice-1/staff');
		expect(container.querySelectorAll('form, input, button')).toHaveLength(0);
	});

	// #266: an Invitation carries the Membership, so the form has to ask
	// for it -- a zero-role membership is no longer reachable.
	it('asks for the roles and employment type the invitee will hold', async () => {
		await setup();

		await expect.element(testPage.getByRole('group', { name: 'Roles' })).toBeVisible();
		await expect.element(testPage.getByRole('group', { name: 'Employment type' })).toBeVisible();
	});

	// #1912, ADR-0055: both are facts about somebody else, so neither is
	// answered for the Owner -- a Send pressed unread cannot invite an
	// employee Doula who is not one.
	it('opens with no role ticked and no employment type chosen', async () => {
		await setup();

		for (const role of ['Owner', 'Admin', 'Doula'])
			await expect.element(testPage.getByRole('checkbox', { name: role })).not.toBeChecked();
		for (const type of ['Employee', 'Contractor'])
			await expect.element(testPage.getByRole('radio', { name: type })).not.toBeChecked();
	});

	it('sends the role and the employment type the Owner chose', async () => {
		await setup();

		await fillAndSubmit('lena@example.com', { role: 'Admin', employmentType: 'Contractor' });

		expect(apiFetchWithSession).toHaveBeenCalledWith(
			expect.stringContaining('/staff/invitations'),
			expect.objectContaining({
				body: JSON.stringify({ email: 'lena@example.com', roles: ['admin'], employmentType: 'contractor' })
			})
		);
	});

	// After a send the form is blank again for the next person, with
	// nothing chosen -- not the last person's answers, and not a default.
	it('opens blank again after an invitation is sent', async () => {
		await setup();

		await fillAndSubmit('lena@example.com');

		await expect
			.element(testPage.getByText('An email with a link to join is on its way to lena@example.com.'))
			.toBeVisible();
		await expect.element(testPage.getByRole('checkbox', { name: 'Doula' })).not.toBeChecked();
		await expect.element(testPage.getByRole('radio', { name: 'Employee' })).not.toBeChecked();
	});

	it('refuses to send an invitation with no employment type chosen', async () => {
		await setup();

		await fillAndSubmit('lena@example.com', { employmentType: '' });

		// In the summary, linking to the group's first option, and under the
		// group's own legend (GOV.UK's Radios error message).
		await expect
			.element(testPage.getByRole('link', { name: 'Select an employment type' }))
			.toHaveAttribute('href', '#invite-employment-type-employee');
		await expect.element(testPage.getByText('Select an employment type').last()).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	// The Invitation has no name column: a person names herself when she
	// accepts, so the Owner is never asked to.
	it('does not ask the Owner for the invitee name', async () => {
		await setup();

		await expect.element(testPage.getByLabelText('Their name')).not.toBeInTheDocument();
	});

	// The AC's point: the token is mailed to the invited address and to
	// nowhere else, so this screen has no link to copy.
	it('confirms the email is on its way without showing an accept link', async () => {
		await setup();

		await fillAndSubmit('lena@example.com');

		await expect
			.element(testPage.getByText('An email with a link to join is on its way to lena@example.com.'))
			.toBeVisible();
		await expect.element(testPage.getByText('accept-invite#token=')).not.toBeInTheDocument();
	});

	// #425: the page is a FormPage instance, not hand-rolled layout. The
	// h1 and the form measure come from the Template, and neither of the
	// two groups is named, so `invite` must print no legend it did not ask
	// for -- Roles and Employment type are MembershipFields' own.
	it('renders through FormPage, with no legend either group did not ask for', async () => {
		const { container } = await setup();

		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'Invite a Staff member' }))
			.toBeVisible();
		expect(container.querySelector('center-l')).toHaveAttribute('max', 'var(--form-max)');
		expect([...container.querySelectorAll('legend')].map((legend) => legend.textContent)).toEqual([
			'Roles',
			'Employment type'
		]);
	});

	// Fitts's Law, per the brief: the submit sits at the end of the form
	// the person just filled in, not in a toolbar away from it.
	it('renders the submit at the end of the form, after the last field', async () => {
		await setup();

		const lastField = testPage.getByRole('radio', { name: 'Contractor' }).element();
		const submit = testPage.getByRole('button', { name: 'Send invite' }).element();

		expect(
			lastField.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
	});

	it('refuses to send an invitation carrying no roles', async () => {
		await setup();

		await fillAndSubmit('lena@example.com', { role: '' });

		// GOV.UK's verb for picking from options on screen is "Select", and an
		// error message is not a sentence in prose, so it takes no full stop
		// (#467). It appears twice: in the summary, linking to the group's
		// first checkbox, and under the group's own legend.
		await expect
			.element(testPage.getByRole('link', { name: 'Select at least one role' }))
			.toHaveAttribute('href', '#invite-roles-owner');
		await expect.element(testPage.getByText('Select at least one role').last()).toBeVisible();
		// Nothing was sent, so nothing is confirmed as on its way.
		await expect
			.element(testPage.getByText('An email with a link to join is on its way to lena@example.com.'))
			.not.toBeInTheDocument();
	});

	it('shows the error the server gives back', async () => {
		await setup({
			response: jsonResponse('That address already holds a membership at this Practice.', 409)
		});

		await fillAndSubmit('here@example.com');

		await expect
			.element(testPage.getByText('That address already holds a membership at this Practice.'))
			.toBeVisible();
	});

	/*
	 * The thrown message is the network's, not the Invitation's -- an
	 * `Error: Network down` is not something the Owner can act on, and it
	 * names nothing on this page. Since #467 the reader gets one sentence
	 * she can act on instead.
	 */
	it('owns the failure when the request never reaches the server', async () => {
		await setup({ rejectWith: new Error('Network down') });

		await fillAndSubmit('lena@example.com');

		await expect
			.element(testPage.getByText('There is a problem with the service. Try again in a few minutes.'))
			.toBeVisible();
		await expect.element(testPage.getByText('Network down')).not.toBeInTheDocument();
	});
});
