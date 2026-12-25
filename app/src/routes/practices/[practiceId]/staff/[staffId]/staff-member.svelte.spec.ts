import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { findDuplicateIds } from '#lib/duplicateIds.js';
import { gotoWithOutcome } from '#lib/outcome.js';
import { captureLanding } from '#lib/testOutcome.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
// RecordDetail and DataTable lay out through the primitives and the
// tokens, which the real app loads in its root layout.
import '#lib/styles/app.css';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { asBusyDoula, asContractor, asContractorDoula, careOf, fixture } from './page.fixture.js';
import { noNpiRoster, roster } from '../page.fixture.js';
import { defined } from '#testing/defined.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { expectOpenOffersInDialog, heldBy } from '../openOffers.fixture.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The page, the roster and both histories come from the fixture (#596).
 * This spec owns what is not the happy path -- a read that fails, a
 * second page, an act that is refused -- each written as a departure from
 * the fixture at the test that needs it.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

function refusal(message: string, status = 409): Response {
	return jsonResponse({ code: 'FAILED_PRECONDITION', message }, status);
}

const owner = defined(roster.members[0]);
const contractor = defined(roster.members[1]);
const { session } = fixture.pageData as { session: Record<string, unknown> };

/**
 * A departure from the fixture: the answer to one request, or undefined
 * to let the fixture answer it.
 */
type Answer = (path: string, init?: RequestInit) => Response | undefined;

interface Options {
	answer?: Answer;
	asAdmin?: boolean;
	variant?: typeof asContractor;
}

function isRosterRead(path: string): boolean {
	return path.endsWith('/staff');
}

function deleteOf(segment: string): (path: string, init?: RequestInit) => boolean {
	return (path, init) => path.endsWith(segment) && init?.method === 'DELETE';
}

const isEndSessions = deleteOf('/sessions');
const isRemove = deleteOf('/membership');

// Nothing older than the first pages the fixture holds.
const noOlderEntries: Answer = (path) => (path.includes('?cursor=') ? jsonResponse({ items: [], hasMore: false }) : undefined);

// No departure: the fixture answers every request.
function fromFixture(): undefined {}

async function setup({ answer = fromFixture, asAdmin = false, variant }: Options = {}) {
	const shown = { ...fixture, ...variant };
	Object.assign(pageState, toPageState(shown));
	if (asAdmin) pageState.data = { session: { ...session, roles: ['admin'] } };
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
		Promise.resolve(answer(path, init) ?? (init?.method === 'DELETE' ? jsonResponse({}) : shown.respond!(path)))
	);
	await testPage.viewport(1440, 900);
	await render(Page, {});
}

function requests(piece: string): unknown[][] {
	return apiFetchWithSession.mock.calls.filter((call: unknown[]) => String(call[0]).includes(piece));
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
});

describe("a Staff member's page", () => {
	it('names the person, links back to the roster, and shows the facts', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: owner.name })).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Staff' }).query()).toBeNull();
		await expect.element(testPage.getByText(owner.email)).toBeVisible();
		await expect.element(testPage.getByText('Owner, Admin', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Employee', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText(/^New York, self-reported /)).toBeVisible();
	});

	// GOV.UK's Summary list row action: one Change per fact an Owner may
	// change, each to its own question page, never a form in the row.
	it('offers an Owner one Change for roles and one for employment type, each to its own question page', async () => {
		await setup();

		const changes = testPage.getByRole('link', { name: 'Change' });
		await expect.element(changes.first()).toHaveAttribute('href', `/practices/practice-1/staff/${owner.staffId}/roles`);
		await expect.element(changes.nth(1)).toHaveAttribute('href', `/practices/practice-1/staff/${owner.staffId}/employment-type`);
		expect(changes.elements()).toHaveLength(2);
		expect(testPage.getByRole('group').elements()).toHaveLength(0);
	});

	it("offers an Owner the way in to vouching on another member's record", async () => {
		await setup({ variant: asContractor });

		await expect
			.element(testPage.getByRole('link', { name: 'Send a recovery code' }))
			.toHaveAttribute('href', `/practices/practice-1/staff/${contractor.staffId}/mfa-recovery`);
	});

	it('offers no recovery code for a member with no second factor', async () => {
		await setup({
			variant: asContractor,
			answer: (path) => (path.endsWith('/mfa-recovery') ? jsonResponse({ hasSecondFactor: false }) : undefined)
		});

		await expect.element(testPage.getByRole('heading', { level: 1, name: contractor.name })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Access' })).toBeVisible();
		expect(requests('/mfa-recovery')).toHaveLength(1);
		expect(testPage.getByRole('link', { name: 'Send a recovery code' }).elements()).toHaveLength(0);
	});

	it('still offers a recovery code when the second factor could not be read', async () => {
		await setup({
			variant: asContractor,
			answer: (path) => (path.endsWith('/mfa-recovery') ? refusal('Try again.', 502) : undefined)
		});

		await expect.element(testPage.getByRole('link', { name: 'Send a recovery code' })).toBeVisible();
	});

	it('offers no recovery code to the Owner on her own record', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: owner.name })).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Send a recovery code' }).elements()).toHaveLength(0);
	});

	it('offers an Admin every act on a member who is not an Owner', async () => {
		await setup({ asAdmin: true, variant: asContractor });

		await expect.element(testPage.getByRole('link', { name: 'Send a recovery code' })).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Change' }).elements()).toHaveLength(2);
		await expect.element(testPage.getByRole('button', { name: 'End sessions everywhere' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Remove from this Practice' })).toBeVisible();
	});

	// #4250: only an Owner acts on an Owner, so nothing is offered that
	// would 403, and the second factor is not asked about.
	it("offers an Admin an Owner's facts and histories, and none of the acts", async () => {
		await setup({ asAdmin: true });

		await expect.element(testPage.getByRole('heading', { name: 'Activity' })).toBeVisible();
		await expect.element(testPage.getByText('Joined as Owner, Admin, Doula (Employee)').first()).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Change' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('link', { name: 'Send a recovery code' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('heading', { name: 'Access' }).elements()).toHaveLength(0);
		expect(requests('/mfa-recovery')).toHaveLength(0);
	});

	it('says when the roster no longer holds the person', async () => {
		await setup({ answer: (path) => (isRosterRead(path) ? jsonResponse({ ...roster, members: [contractor] }) : undefined) });

		await expect.element(testPage.getByText('That Staff member is not on this practice roster.')).toBeVisible();
		// Never just "— DoulaCloud", which is what a move here announced (#2246).
		expect(document.title).toBe('Staff member — DoulaCloud');
	});

	it('says why the roster could not be read', async () => {
		await setup({
			answer: (path) => (isRosterRead(path) ? refusal('Server rejected the Staff list request', 403) : undefined)
		});

		await expect.element(testPage.getByText('Server rejected the Staff list request')).toBeVisible();
	});

	it('says what the change that led here did, before the title', async () => {
		Object.assign(pageState, toPageState(fixture));
		goto.mockImplementationOnce(async () => {
			await setup();
		});

		await gotoWithOutcome(fixture.url, `${owner.name}'s roles are now Owner and Admin.`);

		const message = testPage.getByRole('status').filter({ hasText: 'roles are now Owner and Admin.' });
		await expect.element(message).toBeVisible();
		await expect.element(message).toHaveFocus();
	});

	// #666: DataTable draws each history twice, once per tree.
	it('emits no duplicate id', async () => {
		await setup();
		await expect.element(testPage.getByText('Joined as Owner, Admin, Doula (Employee)').first()).toBeVisible();

		expect(document.querySelectorAll('[id]').length).toBeGreaterThan(0);
		expect(findDuplicateIds(document)).toEqual([]);
	});
});

/*
 * The two histories, read with the page rather than behind a disclosure
 * (#459, #872). DataTable draws every row into both of its trees, so text
 * inside one is matched with `.first()`: the wide viewport shows the
 * <table>, which comes first.
 */
describe("a Staff member's histories", () => {
	it('reads both histories with the page, once each, as one Activity', async () => {
		await setup();

		await expect.element(testPage.getByText('Employment type changed from Employee to Contractor').first()).toBeVisible();
		expect(requests('/work-state-history')).toHaveLength(1);
		expect(requests('/membership-history')).toHaveLength(1);
		expect(testPage.getByRole('heading', { name: 'Membership history' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('heading', { name: 'Work state history' }).elements()).toHaveLength(0);
	});

	// A page of one history that ends later than the other's holds back the
	// entries it has not yet reached, so loading more never inserts a line
	// above one already read.
	it('holds back entries older than where the other history has been read to', async () => {
		await setup({ answer: noOlderEntries });

		await expect.element(testPage.getByText('Joined as Owner, Admin, Doula (Employee)').first()).toBeVisible();
		expect(testPage.getByText('Changed from District of Columbia to New York').elements()).toHaveLength(0);

		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText('Changed from District of Columbia to New York').first()).toBeVisible();
	});

	// A first assertion has no previous value (migration 00043 leaves it
	// NULL), and printing it as a change would invent one never made.
	it('prints a first assertion as a report, and marks one made before joining this practice', async () => {
		await setup({ answer: noOlderEntries });
		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText('Reported North Carolina (before joining this practice)').first()).toBeVisible();
		await expect.element(testPage.getByText(/^Changed from North Carolina to District of Columbia$/).first()).toBeVisible();
	});

	it('names who made each Membership change, which is half of what the audit trail is for', async () => {
		await setup();

		await expect.element(testPage.getByText('Renata Alvarez').first()).toBeVisible();
	});

	it('shows older entries when asked, after the ones already there', async () => {
		await setup({
			answer: (path) =>
				path.includes('/membership-history?cursor=')
					? jsonResponse({
							items: [
								{
									eventId: 'membership-event-0',
									action: 'removed',
									actorName: 'Renata Alvarez',
									previousRoles: ['doula'],
									previousEmploymentType: 'employee',
									createdAt: '2026-07-01T00:00:00Z'
								}
							],
							hasMore: false
						})
					: undefined
		});

		await expect.element(testPage.getByText('Joined as Owner, Admin, Doula (Employee)').first()).toBeVisible();
		await testPage.getByRole('button', { name: 'Load more' }).click();

		await vi.waitFor(() => expect(requests('/membership-history')).toHaveLength(2));
		await expect.element(testPage.getByText('Joined as Owner, Admin, Doula (Employee)').first()).toBeVisible();
	});

	it("says when a history could not be read, without taking the page's other content away", async () => {
		await setup({
			answer: (path) => (path.includes('/work-state-history') ? refusal('Failed to load work state history', 500) : undefined)
		});

		await expect.element(testPage.getByText('We could not load the work state history.')).toBeVisible();
		await expect.element(testPage.getByText('Joined as Owner, Admin, Doula (Employee)').first()).toBeVisible();
	});

	it('says when the Membership history could not be read', async () => {
		await setup({
			answer: (path) => (path.includes('/membership-history') ? refusal('Failed to load membership history', 500) : undefined)
		});

		await expect.element(testPage.getByText('We could not load the membership history.')).toBeVisible();
	});

	it('says when nothing is recorded', async () => {
		await setup({
			answer: (path) =>
				path.includes('-history') ? jsonResponse({ items: [], hasMore: false }) : undefined
		});

		await expect.element(testPage.getByText('Nothing recorded.')).toBeVisible();
	});

	it("draws a contractor's page with no roles yet", async () => {
		await setup({ variant: asContractor });

		await expect.element(testPage.getByRole('heading', { level: 1, name: contractor.name })).toBeVisible();
		await expect.element(testPage.getByText('No roles yet')).toBeVisible();
		await expect.element(testPage.getByText('Reported California (before joining this practice)').first()).toBeVisible();
	});
});

/*
 * The Access section: the two acts that end something, last on the page,
 * apart from each other, each behind its own ConfirmDialog.
 */
describe("a Staff member's Access section", () => {
	it('names each act quietly and states what it does in the dialog it opens', async () => {
		await setup({ variant: asContractor });

		await expect.element(testPage.getByRole('heading', { name: 'Access' })).toBeVisible();
		await testPage.getByRole('button', { name: 'End sessions everywhere' }).click();
		await expect
			.element(testPage.getByRole('dialog').getByText(`${contractor.name} is signed out on every device immediately.`))
			.toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await testPage.getByRole('button', { name: 'Remove from this Practice' }).click();
		await expect
			.element(
				testPage
					.getByRole('dialog')
					.getByText(`${contractor.name} loses access to this Practice's Clients immediately. ${contractor.name}'s account`, { exact: false })
			)
			.toBeVisible();
	});

	it('ends every session the person holds, and says so', async () => {
		await setup({ variant: asContractor });

		await testPage.getByRole('button', { name: 'End sessions everywhere' }).click();
		await testPage.getByRole('dialog').getByRole('button', { name: 'End sessions everywhere' }).click();

		await expect.element(testPage.getByText('Sessions ended.')).toBeVisible();
		expect(requests('/sessions')).toHaveLength(1);
	});

	it('keeps the dialog open with the reason when ending sessions is refused', async () => {
		await setup({ answer: (path, init) => (isEndSessions(path, init) ? refusal('only a Practice Owner can do that', 403) : undefined) });

		await testPage.getByRole('button', { name: 'End sessions everywhere' }).click();
		const dialog = testPage.getByRole('dialog');
		await dialog.getByRole('button', { name: 'End sessions everywhere' }).click();

		await expect.element(dialog.getByText('only a Practice Owner can do that')).toBeVisible();
		await expect.element(dialog.getByText(/signed out on every device immediately/)).not.toBeInTheDocument();

		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await testPage.getByRole('button', { name: 'End sessions everywhere' }).click();

		await expect.element(dialog.getByText(/signed out on every device immediately/)).toBeVisible();
		await expect.element(dialog.getByText('only a Practice Owner can do that')).not.toBeInTheDocument();
	});

	it('removes the person and lands on the roster, which says so', async () => {
		await setup({ variant: asContractor });
		const landing = captureLanding(goto);

		await testPage.getByRole('button', { name: 'Remove from this Practice' }).click();
		await testPage.getByRole('dialog').getByRole('button', { name: 'Remove from this Practice' }).click();

		await vi.waitFor(() => expect(landing.href).toBe('/practices/practice-1/staff'));
		expect(landing.message).toBe(`${contractor.name} was removed from this Practice.`);
	});

	it('keeps the dialog open with the reason when removing is refused', async () => {
		await setup({
			variant: asContractor,
			answer: (path, init) => (isRemove(path, init) ? refusal('a practice must keep at least one Owner') : undefined)
		});

		await testPage.getByRole('button', { name: 'Remove from this Practice' }).click();
		const dialog = testPage.getByRole('dialog');
		await dialog.getByRole('button', { name: 'Remove from this Practice' }).click();

		await expect.element(dialog.getByText('a practice must keep at least one Owner')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('links to the open Offers the person holds when removing is refused over them (#4290)', async () => {
		const message = 'Withdraw the open Offers before you remove this Staff member.';
		await setup({
			variant: asContractor,
			answer: (path, init) => (isRemove(path, init) ? jsonResponse(heldBy(message), 409) : undefined)
		});

		await testPage.getByRole('button', { name: 'Remove from this Practice' }).click();
		await testPage.getByRole('dialog').getByRole('button', { name: 'Remove from this Practice' }).click();

		await expectOpenOffersInDialog(message);
	});
});

const agency = (path: string) =>
	isRosterRead(path) ? jsonResponse({ ...roster, members: [owner, { ...contractor, roles: ['owner'] }] }) : undefined;

/*
 * The reader's own record (#3130): second person, and no removing the
 * Practice's only Owner. The fixture's roster holds one Owner, which is a
 * Practice of one; an agency is the same roster with a second Owner.
 */
describe('the Access section on her own record', () => {

	it('speaks to her, and offers no removal, on a Practice of one', async () => {
		await setup();

		await expect
			.element(testPage.getByText('You are the only Owner, so you cannot remove yourself. To close this Practice, delete it in Settings.'))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Delete this Practice' }))
			.toHaveAttribute('href', '/practices/practice-1/settings/delete');
		expect(testPage.getByRole('button', { name: 'Remove from this Practice' }).elements()).toHaveLength(0);
		expect(document.body.textContent).not.toContain(owner.name + ' is signed out');
	});

	it('still ends her own sessions', async () => {
		await setup();

		await testPage.getByRole('button', { name: 'End sessions everywhere' }).click();
		await expect.element(testPage.getByRole('dialog').getByText('You are signed out on every device immediately.')).toBeVisible();
	});

	it('lets her leave an agency, in the second person, and says so on the roster', async () => {
		await setup({ answer: agency });
		const landing = captureLanding(goto);

		await testPage.getByRole('button', { name: 'Remove from this Practice' }).click();
		const dialog = testPage.getByRole('dialog');
		await expect.element(dialog.getByText("You lose access to this Practice's Clients immediately.")).toBeVisible();
		await dialog.getByRole('button', { name: 'Remove from this Practice' }).click();

		await vi.waitFor(() => expect(landing.href).toBe('/practices/practice-1/staff'));
		expect(landing.message).toBe('You were removed from this Practice.');
	});

	it('speaks of another member in the third person and still offers to remove her', async () => {
		await setup({ variant: asContractor });

		await expect.element(testPage.getByRole('button', { name: 'Remove from this Practice' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Remove from this Practice' }).click();
		await expect
			.element(testPage.getByRole('dialog').getByText(`${contractor.name} loses access to this Practice's Clients immediately.`, { exact: false }))
			.toBeVisible();
	});
});

const busyDoula = defined(noNpiRoster.members[2]);
const contractorDoula = defined(noNpiRoster.members[3]);
const herCare = defined(careOf[busyDoula.staffId]);
const freeClient = {
	...defined(careOf[contractorDoula.staffId]).items[0]!,
	name: 'Imani Brooks'
};
const freeEngagementId = freeClient.openEngagements![0]!.engagementId;

const isAttach = (path: string, init?: RequestInit) => init?.method === 'PUT' && path.includes('/attachments/');
const isPickerRead = (path: string) => path.endsWith('/clients?live=true');
const isClientsPost = (path: string) => path.endsWith('/clients/list');

function bodyOf(init?: RequestInit): Record<string, unknown> {
	return JSON.parse(init?.body as string) as Record<string, unknown>;
}

function picking(...items: unknown[]): Answer {
	return (path) => (isPickerRead(path) ? jsonResponse({ items, hasMore: false }) : undefined);
}

describe('the Clients section', () => {
	it('lists the care the person is on, each a link to its Engagement, with no due date after a loss', async () => {
		await setup({ variant: asBusyDoula });

		const section = testPage.getByRole('region', { name: 'Clients' });
		await expect
			.element(section.getByRole('link', { name: 'Persephone Adeyemi-Wollstonecraft-Featherstonehaugh' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-0');
		expect(section.getByRole('link').elements()).toHaveLength(herCare.items.length);
		await expect.element(section.getByText('Birth, ended Dec 10', { exact: false })).toBeVisible();
	});

	it("leaves out a Client's other care, which someone else holds", async () => {
		const [first] = herCare.items;
		const held = { ...first!, openEngagements: [...first!.openEngagements!, { engagementId: 'other', kind: 'postpartum', engagementStatus: 'active', doulaIds: ['staff-9'], doulaNames: ['Joss'] }] };
		await setup({ variant: asBusyDoula, answer: (path) => (path.includes('/clients?doula=') ? jsonResponse({ items: [held], hasMore: false }) : undefined) });

		await expect.element(testPage.getByRole('link', { name: first!.name })).toBeVisible();
		expect(testPage.getByRole('region', { name: 'Clients' }).getByRole('link').elements()).toHaveLength(1);
	});

	it('says so when the person is on none', async () => {
		await setup();

		await expect.element(testPage.getByText('No Clients in care')).toBeVisible();
	});

	it('reads the next page with the cursor in a body, never in the address', async () => {
		await setup({
			variant: asBusyDoula,
			answer: (path) =>
				isClientsPost(path)
					? jsonResponse({ items: [{ ...freeClient, openEngagements: [{ ...freeClient.openEngagements![0]!, doulaIds: [busyDoula.staffId] }] }], hasMore: false })
					: undefined
		});

		await testPage.getByRole('button', { name: 'Load more Clients' }).click();

		await expect.element(testPage.getByRole('link', { name: freeClient.name })).toBeVisible();
		const [, init] = requests('/clients/list')[0] as [string, RequestInit];
		expect(bodyOf(init)).toMatchObject({ doula: busyDoula.staffId, cursor: 'cursor-1' });
		expect(requests('cursor-1')).toHaveLength(0);
	});

	it('says when the Clients could not be read, and reads them again when asked', async () => {
		let isDown = true;
		await setup({ variant: asBusyDoula, answer: (path) => (isDown && path.includes('/clients?doula=') ? refusal('no', 500) : undefined) });

		await expect.element(testPage.getByText('We could not load the Clients.')).toBeVisible();
		isDown = false;
		await testPage.getByRole('button', { name: 'Try again' }).click();

		await expect.element(testPage.getByRole('link', { name: herCare.items[0]!.name })).toBeVisible();
	});
});

describe('adding a Doula to a Client from the page', () => {
	it.each([
		['an Owner', false],
		['an Admin', true]
	])('lets %s add the Doula by the same request as the Engagement, and says the same words', async (_, asAdmin) => {
		let isAdded = false;
		await setup({
			variant: asBusyDoula,
			asAdmin,
			answer: (path, init) => {
				if (isAttach(path, init)) {
					isAdded = true;
					return jsonResponse({ engagementId: freeEngagementId, doulas: [], canAttachSelf: false });
				}
				if (isAdded && path.includes('/clients?doula=')) {
					return jsonResponse({ items: [{ ...freeClient, openEngagements: [{ ...freeClient.openEngagements![0]!, doulaIds: [busyDoula.staffId] }] }], hasMore: false });
				}
				return picking(herCare.items[0], freeClient)(path, init);
			}
		});

		await testPage.getByRole('button', { name: 'Add to a Client' }).click();
		const drawer = testPage.getByRole('dialog', { name: 'Add to a Client' });
		await expect.element(drawer.getByText(busyDoula.name)).toBeVisible();
		await drawer.getByRole('button', { name: freeClient.name }).click();
		expect(drawer.getByText(herCare.items[0]!.name).elements()).toHaveLength(0);
		await expect.element(drawer.getByRole('button', { name: 'Add to this Client' })).toHaveFocus();
		await drawer.getByRole('button', { name: 'Add to this Client' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: `${busyDoula.name} is on this work.` })).toHaveFocus();
		await expect.element(testPage.getByRole('link', { name: freeClient.name })).toBeVisible();
		expect(requests('/attachments/')).toEqual([
			[`/api/practices/practice-1/engagements/${freeEngagementId}/attachments/${busyDoula.staffId}`, expect.objectContaining({ method: 'PUT' })]
		]);
	});

	it('speaks to a Doula on her own page', async () => {
		const self = { ...owner, roles: ['owner', 'doula'], employmentType: 'contractor' };
		await setup({
			answer: (path, init) => {
				if (isRosterRead(path)) return jsonResponse({ ...roster, members: [self] });
				return isAttach(path, init) ? jsonResponse({ engagementId: freeEngagementId, doulas: [], canAttachSelf: false }) : picking(freeClient)(path, init);
			}
		});

		await testPage.getByRole('button', { name: 'Add to a Client' }).click();
		await testPage.getByRole('dialog').getByRole('button', { name: freeClient.name }).click();
		await testPage.getByRole('button', { name: 'Add to this Client' }).click();

		await expect.element(testPage.getByText('You are on this work.')).toBeVisible();
	});

	it('offers one Add to a Client, in the empty list itself', async () => {
		const self = { ...owner, roles: ['owner', 'doula'] };
		await setup({
			answer: (path, init) => (isRosterRead(path) ? jsonResponse({ ...roster, members: [self] }) : picking(freeClient)(path, init))
		});

		await expect.element(testPage.getByText('No Clients in care')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Add to a Client' }).elements()).toHaveLength(1);
		await testPage.getByRole('button', { name: 'Add to a Client' }).click();

		await expect.element(testPage.getByRole('dialog', { name: 'Add to a Client' })).toBeVisible();
	});

	it("lists a contractor's Clients and offers no way to add one", async () => {
		await setup({ variant: asContractorDoula });

		await expect.element(testPage.getByRole('link', { name: 'Quinn Dunmore' })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Add to a Client' }).elements()).toHaveLength(0);
	});

	it('offers no way to add a person who is not a Doula', async () => {
		await setup();

		await expect.element(testPage.getByText('No Clients in care')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Add to a Client' }).elements()).toHaveLength(0);
	});

	it('keeps the refusal in the Drawer, and lets another Client be chosen', async () => {
		await setup({
			variant: asBusyDoula,
			answer: (path, init) => (isAttach(path, init) ? refusal('This work has completed, so nobody can be put on it.') : picking(freeClient)(path, init))
		});

		await testPage.getByRole('button', { name: 'Add to a Client' }).click();
		const drawer = testPage.getByRole('dialog');
		await drawer.getByRole('button', { name: freeClient.name }).click();
		await drawer.getByRole('button', { name: 'Add to this Client' }).click();
		await expect.element(drawer.getByText('This work has completed, so nobody can be put on it.')).toBeVisible();

		await drawer.getByRole('button', { name: 'Change whose care' }).click();
		await expect.element(drawer.getByRole('button', { name: freeClient.name })).toHaveFocus();
		expect(drawer.getByText('This work has completed').elements()).toHaveLength(0);
	});

	// Five rows and a search, so the Drawer never scrolls at 320px; the name typed goes in a body.
	it('shows the first five and finds the rest by name, with nothing to scroll at 320px', async () => {
		const others = Array.from({ length: 6 }, (_, index) => ({
			...freeClient,
			clientId: `c-${index}`,
			name: `Client ${index}`,
			openEngagements: [{ ...freeClient.openEngagements![0]!, engagementId: `free-${index}`, doulaIds: ['staff-9'] }]
		}));
		await setup({
			variant: asBusyDoula,
			answer: (path, init) => (isClientsPost(path) ? jsonResponse({ items: [freeClient], hasMore: false }) : picking(...others)(path, init))
		});
		await testPage.viewport(320, 640);

		await testPage.getByRole('button', { name: 'Add to a Client' }).click();
		const drawer = testPage.getByRole('dialog');
		await expect.element(drawer.getByText('First 5 shown')).toBeVisible();
		expect(drawer.getByRole('listitem').elements()).toHaveLength(5);
		const body = drawer.getByRole('list').element().closest<HTMLElement>('.body')!;
		expect(body.scrollHeight).toBeLessThanOrEqual(body.clientHeight);

		await drawer.getByRole('searchbox', { name: 'Find a Client by name' }).fill('Imani');
		await expect.element(drawer.getByRole('button', { name: freeClient.name })).toBeVisible();
		await vi.waitFor(() => expect(drawer.getByRole('listitem').elements()).toHaveLength(1));
		const [, init] = requests('/clients/list')[0] as [string, RequestInit];
		expect(bodyOf(init)).toMatchObject({ name: 'Imani' });
		expect(requests('Imani')).toHaveLength(0);
	});

	it('draws five with no search, and gains one from the sixth', async () => {
		const others = Array.from({ length: 5 }, (_, index) => ({
			...freeClient,
			clientId: `c-${index}`,
			name: `Client ${index}`,
			openEngagements: [{ ...freeClient.openEngagements![0]!, engagementId: `free-${index}` }]
		}));
		await setup({ variant: asBusyDoula, answer: picking(...others) });

		await testPage.getByRole('button', { name: 'Add to a Client' }).click();
		const drawer = testPage.getByRole('dialog');

		await expect.element(drawer.getByRole('button', { name: 'Client 4' })).toBeVisible();
		await expect.element(drawer.getByRole('searchbox', { name: 'Find a Client by name' })).not.toBeInTheDocument();
		await expect.element(drawer.getByText(/shown/)).not.toBeInTheDocument();
	});

	it('reads past a page of Clients the Doula already has', async () => {
		await setup({
			variant: asBusyDoula,
			answer: (path) => {
				if (isPickerRead(path)) return jsonResponse(herCare);
				return isClientsPost(path) ? jsonResponse({ items: [freeClient], hasMore: false }) : undefined;
			}
		});

		await testPage.getByRole('button', { name: 'Add to a Client' }).click();

		await expect.element(testPage.getByRole('dialog').getByRole('button', { name: freeClient.name })).toBeVisible();
	});

	it('offers no erased Client, and says nobody matches a search that finds only one', async () => {
		const erased = { ...freeClient, clientId: 'erased', name: 'Erased Client', standing: 'erased', openEngagements: [{ ...freeClient.openEngagements![0]!, engagementId: 'erased-care' }] };
		const others = Array.from({ length: 11 }, (_, index) => ({ ...freeClient, clientId: `c-${index}`, name: `Client ${index}`, openEngagements: [{ ...freeClient.openEngagements![0]!, engagementId: `free-${index}` }] }));
		await setup({
			variant: asBusyDoula,
			answer: (path, init) => {
				if (isClientsPost(path)) return jsonResponse({ items: bodyOf(init)['live'] === true ? [] : [erased], hasMore: false });
				if (isPickerRead(path)) return jsonResponse({ items: others, hasMore: false });
				return path.endsWith('/clients') ? jsonResponse({ items: [erased, ...others], hasMore: false }) : undefined;
			}
		});

		await testPage.getByRole('button', { name: 'Add to a Client' }).click();
		const drawer = testPage.getByRole('dialog');
		await expect.element(drawer.getByRole('button', { name: 'Client 0' })).toBeVisible();
		expect(drawer.getByText('Erased Client').elements()).toHaveLength(0);
		await drawer.getByRole('searchbox', { name: 'Find a Client by name' }).fill('erased');

		await expect.element(drawer.getByRole('paragraph').getByText('No other Clients in care match')).toBeVisible();
	});

	it('says when there is nobody left to add, and when the read failed', async () => {
		let isDown = true;
		await setup({ variant: asBusyDoula, answer: (path, init) => (isDown && isPickerRead(path) ? refusal('no', 500) : picking()(path, init)) });

		await testPage.getByRole('button', { name: 'Add to a Client' }).click();
		const drawer = testPage.getByRole('dialog');
		await expect.element(drawer.getByText('We could not load the Clients.')).toBeVisible();
		isDown = false;
		await drawer.getByRole('button', { name: 'Try again' }).click();

		await expect.element(drawer.getByText('No other Clients in care')).toBeVisible();
	});
});

const withAPickedColor: Answer = (path) =>
	isRosterRead(path)
		? jsonResponse({ ...noNpiRoster, members: noNpiRoster.members.map((member) => (member.staffId === asBusyDoula.params!.staffId ? { ...member, color: 'bold-olive' } : member)) })
		: undefined;

describe("a Doula's color (#4589)", () => {
	it('is named, with a way to change it for an Admin too', async () => {
		await setup({ variant: asBusyDoula, answer: withAPickedColor, asAdmin: true });

		await expect.element(testPage.getByText('Bold olive')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Change' }).last())
			.toHaveAttribute('href', `/practices/practice-1/staff/${asBusyDoula.params!.staffId}/color`);
	});

	it('is Automatic until someone picks', async () => {
		await setup({ variant: asBusyDoula });

		await expect.element(testPage.getByText('Automatic', { exact: true })).toBeVisible();
	});

	it('is not on the page of a Staff member who is no Doula', async () => {
		await setup({ variant: asContractor });
		await expect.element(testPage.getByRole('heading', { level: 1, name: contractor.name })).toBeVisible();
		expect(testPage.getByText('Automatic', { exact: true }).elements()).toHaveLength(0);
	});
});
