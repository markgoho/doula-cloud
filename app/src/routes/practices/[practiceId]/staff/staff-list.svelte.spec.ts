import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { noteWrite } from '#lib/heldReads.svelte.js';
import { findDuplicateIds } from '#lib/duplicateIds.js';
import { gotoWithOutcome } from '#lib/outcome.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
// DataTable's frame needs stack-l's display:block default (primitives.css)
// to work as a container-query context -- see DataTable.svelte.spec.ts. This
// route's ListPage (#491) also needs the primitives registered, not just
// their CSS: <center-l max="none"> only lifts the default var(--measure) cap
// via the custom element's own attribute handling, and an unregistered
// center-l never runs it, leaving every DataTable narrower than its floor.
import '#lib/styles/app.css';
import Page from './+page.svelte';
import { toPageState } from '../../../routeFixture.js';
import { fixture, roster } from './page.fixture.js';
import { defined } from '#testing/defined.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { expectOpenOffersInDialog, heldBy } from './openOffers.fixture.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The `page` this route reads comes from its own fixture (#596), so the
 * params this spec installs and the params the continuum sweep installs
 * are one description. `vi.mock` is hoisted above every import, so the
 * object is declared empty here and filled from the fixture once the
 * imports have run.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

function textResponse(message: string): Response {
	return jsonResponse({ code: 'FAILED_PRECONDITION', message }, 403);
}

const { members } = roster;
const { session } = fixture.pageData as { session: Record<string, unknown> };
const invitations = roster.invitations.items;
const ownerMember = defined(members[0]);
const contractorMember = defined(members[1]);
const liveInvitation = defined(invitations[0]);
const lapsedInvitation = defined(invitations[1]);

interface MockOptions {
	roster?: { members: typeof members; invitations: typeof invitations };
	listOk?: boolean;
	// What a refused roster read answers with, in place of the 403; an
	// Error is a read that never reached the server.
	listResponse?: Response | Error;
	revokeResponse?: Response;
	isInvitationless?: boolean;
	roles?: string[];
}

// The API double is stateful: a successful revoke changes what the next
// roster read returns, so a test can assert on the screen the Owner ends
// up looking at rather than on the request that got her there.
function mockApi({ roster: heldRoster = { members, invitations }, listOk = true, listResponse, revokeResponse }: MockOptions = {}) {
	const state = structuredClone(heldRoster);
	apiFetchWithSession.mockImplementation((path: string) => {
		if (path.endsWith('/revoke')) {
			if (revokeResponse) return Promise.resolve(revokeResponse);
			const invitationId = path.split('/').at(-2);
			state.invitations = state.invitations.filter((invitation) => invitation.invitationId !== invitationId);
			return Promise.resolve(jsonResponse({}));
		}
		if (listResponse instanceof Error) return Promise.reject(listResponse);
		return Promise.resolve(
			listOk
				? jsonResponse({ members: state.members, invitations: { items: state.invitations, hasMore: false } })
				: (listResponse ?? textResponse('Server rejected the Staff list request'))
		);
	});
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

async function setup(options: MockOptions = {}) {
	if (options.roles) {
		Object.assign(pageState, toPageState({ ...fixture, pageData: { session: { ...session, roles: options.roles } } }));
	}
	await testPage.viewport(1200, 800);
	mockApi(options);
	await render(Page, {});
	// The roster arrives from onMount; several tests read the DOM
	// synchronously, so the wait belongs here. Skipped when the load is
	// meant to fail, since then this heading never renders.
	if (options.listOk !== false && !options.isInvitationless) {
		await vi.waitFor(() => testPage.getByRole('heading', { name: 'Pending invitations' }).element());
	}
}

// "Revoke" alone doesn't say which invitation it acts on (#515); the
// address is a sibling joined by aria-describedby, so no accessible query
// names it directly.
function describedByText(button: ReturnType<typeof testPage.getByRole>): string {
	const describedBy = button.element().getAttribute('aria-describedby') ?? '';
	return document.querySelector(`#${describedBy}`)?.textContent ?? '';
}

// Where an element's words start, apart from the box that holds them.
function wordsLeft(element: Element) {
	const range = document.createRange();
	range.selectNodeContents(element);
	return range.getBoundingClientRect().left;
}

async function revokeFirstInvitation() {
	await testPage.getByRole('button', { name: 'Revoke' }).first().click();
	const dialog = testPage.getByRole('dialog', { name: 'Revoke invitation' });
	await dialog.getByRole('button', { name: 'Revoke invitation' }).click();
	return dialog;
}

describe('staff screen', () => {
	it('never scrolls the document sideways at 320px (#508)', async () => {
		await setup();
		await testPage.viewport(320, 800);

		await expect.element(testPage.getByRole('heading', { name: 'Staff' })).toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	it('lists each member as a person, with roles and employment type under the name', async () => {
		await setup();

		await expect.element(testPage.getByRole('link', { name: ownerMember.name, exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Owner and Admin', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('No roles yet, contractor')).toBeVisible();
	});

	it("links each member's name to that Staff member's page, and puts no control in a member row", async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: contractorMember.name, exact: true }))
			.toHaveAttribute('href', `/practices/practice-1/staff/${contractorMember.staffId}`);
		const memberRow = testPage.getByRole('listitem').filter({ hasText: ownerMember.name });
		await expect.element(memberRow.first()).toBeVisible();
		expect(memberRow.first().getByRole('button').elements()).toHaveLength(0);
	});

	it('starts the first person where the page title starts', async () => {
		await setup();

		const title = wordsLeft(testPage.getByRole('heading', { level: 1 }).element());
		const row = testPage.getByRole('listitem').filter({ hasText: ownerMember.name }).first().element();
		expect(Math.abs(row.getBoundingClientRect().left - title), `title ${title}`).toBeLessThanOrEqual(1);
	});

	// #2041: a removal on a Staff member's page lands here and says so.
	it('says what the removal that led here did, before the title', async () => {
		goto.mockImplementationOnce(async () => {
			await setup();
		});

		await gotoWithOutcome(fixture.url, `${ownerMember.name} was removed from this Practice.`);

		const message = testPage.getByRole('status').filter({ hasText: 'was removed from this Practice.' });
		await expect.element(message).toBeVisible();
		await expect.element(message).toHaveFocus();
	});

	it('lists pending invitations as their own group, apart from the members (#261)', async () => {
		await setup();

		await expect.element(testPage.getByText(liveInvitation.address, { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Doula, contractor')).toBeVisible();
		await expect.element(testPage.getByText('Invited', { exact: true })).toBeVisible();
	});

	it('flags an invitation whose email could not be delivered (#339)', async () => {
		await setup();

		const flag = testPage.getByText('Not delivered');
		await expect.element(flag).toBeVisible();
		expect(flag.elements()).toHaveLength(1);
		await expect.element(flag).toHaveClass('error');
	});

	it('flags a lapsed invitation instead of hiding it (#291)', async () => {
		await setup({
			roster: { members, invitations: [{ ...lapsedInvitation, deliveryFailed: false }] }
		});

		await expect.element(testPage.getByText('Expired', { exact: true })).toBeVisible();
	});

	it('draws no invitations group when nobody is invited, and no table at all', async () => {
		await setup({ roster: { members: [], invitations: [] }, isInvitationless: true });

		await expect.element(testPage.getByRole('heading', { name: 'Staff' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Pending invitations' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('table')).not.toBeInTheDocument();
	});

	// #2261: a Doula who types the address is refused the roster read, and
	// the screen answers as Credits does -- the refusal page, with a way to
	// her Practice -- rather than the API's own words under a heading and a
	// link to invite somebody, which she is refused too.
	it('draws the refusal page, with no invite link, when the roster read is refused', async () => {
		await setup({ listOk: false });

		await expect.element(testPage.getByRole('heading', { name: 'You cannot view this' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Go to your Practice overview' })).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Invite a Staff member' }).elements()).toHaveLength(0);
		expect(testPage.getByText('Server rejected the Staff list request').elements()).toHaveLength(0);
		expect(testPage.getByRole('table').elements()).toHaveLength(0);
	});

	it('says a locked Practice is locked, and does not blame the role', async () => {
		await setup({ listOk: false, listResponse: jsonResponse({ code: 'PRACTICE_PENDING_DELETION', message: 'Locked' }, 403) });

		await expect.element(testPage.getByRole('heading', { name: 'This Practice is locked' })).toBeVisible();
	});

	it('draws the problem page when the roster read fails on our side', async () => {
		await setup({ listOk: false, listResponse: new Response('', { status: 500 }) });

		await expect.element(testPage.getByRole('link', { name: 'Go to your Practice overview' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'You cannot view this' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('link', { name: 'Invite a Staff member' }).elements()).toHaveLength(0);
	});

	it('draws the problem page when the roster read never reaches the server', async () => {
		await setup({ listOk: false, listResponse: new TypeError('Failed to fetch') });

		await expect.element(testPage.getByRole('link', { name: 'Go to your Practice overview' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'You cannot view this' }).elements()).toHaveLength(0);
	});

	it('removes a revoked invitation from the pending group', async () => {
		await setup();

		await revokeFirstInvitation();

		await expect.element(testPage.getByText(liveInvitation.address, { exact: true })).not.toBeInTheDocument();
		await expect.element(testPage.getByText(lapsedInvitation.address, { exact: true })).toBeVisible();
	});

	it('shows a per-row error notice when revoking fails', async () => {
		await setup({ revokeResponse: textResponse('no pending invitation found at this practice') });

		const dialog = await revokeFirstInvitation();

		await expect.element(dialog.getByText('no pending invitation found at this practice')).toBeVisible();
	});

	it('links to the open Offers an invitation is held by (#4290)', async () => {
		const message = 'Withdraw the open Offers before you revoke this invitation.';
		await setup({ revokeResponse: jsonResponse(heldBy(message), 409) });

		await revokeFirstInvitation();

		await expectOpenOffersInDialog(message);
	});

	it("names each invitation row's Revoke button by its address (#515)", async () => {
		await setup();

		const revoke = testPage.getByRole('button', { name: 'Revoke' });
		expect(describedByText(revoke.first())).toBe(liveInvitation.address);
		expect(describedByText(revoke.nth(1))).toBe(lapsedInvitation.address);
	});

	// #3762
	it('opens the change page from a live invitation, named by its address, and from no lapsed one', async () => {
		await setup();

		const change = testPage.getByRole('link', { name: 'Change' });
		await expect
			.element(change)
			.toHaveAttribute('href', `/practices/practice-1/staff/invitations/${liveInvitation.invitationId}`);
		expect(describedByText(change)).toBe(liveInvitation.address);
	});

	it('leaves Revoke pressable beside Change', async () => {
		await setup();
		await testPage.viewport(320, 800);

		await testPage.getByRole('button', { name: 'Revoke' }).first().click();

		await expect.element(testPage.getByRole('dialog', { name: 'Revoke invitation' })).toBeVisible();
	});

	it.each([[['owner']], [['owner', 'doula']], [['admin']], [['admin', 'doula']]])('offers %j Invite, Change, and Revoke on a live and a lapsed invitation', async (roles) => {
		await setup({ roles });

		await expect.element(testPage.getByRole('link', { name: 'Invite a Staff member' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Change' })).toBeVisible();
		for (const { address } of [liveInvitation, lapsedInvitation]) {
			const card = testPage.getByRole('listitem').filter({ hasText: address });
			await expect.element(card.getByRole('button', { name: 'Revoke' })).toBeVisible();
		}
	});

	// #4250: only an Owner acts on an Owner's invitation.
	it("offers an Admin an Owner's invitation to read, and an Owner every act on it", async () => {
		const ownersInvitation = { ...liveInvitation, roles: ['owner'] };
		const ownersRoster = { members, invitations: [ownersInvitation] };

		await setup({ roles: ['admin'], roster: ownersRoster });
		const card = testPage.getByRole('listitem').filter({ hasText: ownersInvitation.address });
		await expect.element(card.getByText('Owner, contractor')).toBeVisible();
		expect(card.getByRole('button').elements()).toHaveLength(0);
		expect(card.getByRole('link').elements()).toHaveLength(0);
		cleanup();

		await setup({ roles: ['owner'], roster: ownersRoster });
		await expect.element(card.getByRole('button', { name: 'Revoke' })).toBeVisible();
		await expect.element(card.getByRole('link', { name: 'Change' })).toBeVisible();
	});

	it('emits no duplicate id', async () => {
		await setup();

		expect(document.querySelectorAll('[id]').length).toBeGreaterThan(0);
		expect(findDuplicateIds(document)).toEqual([]);
	});
});

// #3603: a return to Staff draws the roster it held at once, and reads again behind it.
describe('Staff opened again', () => {
	it('draws the roster it last read in its first frame, while it reads again', async () => {
		await setup();
		cleanup();
		apiFetchWithSession.mockImplementation(() => new Promise(() => {}));

		await render(Page, {});

		await expect.element(testPage.getByRole('link', { name: ownerMember.name })).toBeVisible();
	});

	it('draws no answer behind it that a write has overtaken', async () => {
		await setup();
		cleanup();
		const behind = Promise.withResolvers<Response>();
		apiFetchWithSession.mockImplementation(() => behind.promise);
		await render(Page, {});
		await expect.element(testPage.getByText(liveInvitation.address, { exact: true })).toBeVisible();

		noteWrite('/api/practices/practice-1/staff/invitations');
		behind.resolve(jsonResponse({ members, invitations: { items: [lapsedInvitation], hasMore: false } }));
		await new Promise((settled) => { setTimeout(settled, 20); });

		await expect.element(testPage.getByText(liveInvitation.address, { exact: true })).toBeVisible();
	});

	it('keeps the roster when the read behind it fails', async () => {
		await setup();
		cleanup();

		await setup({ listOk: false, listResponse: jsonResponse({ title: 'Unavailable' }, 503) });

		await expect.element(testPage.getByRole('link', { name: ownerMember.name })).toBeVisible();
	});

	it('drops the roster when the read behind it is refused', async () => {
		await setup();
		cleanup();

		await setup({ listOk: false, listResponse: jsonResponse({ title: 'Forbidden' }, 403) });

		await expect.element(testPage.getByRole('link', { name: ownerMember.name })).not.toBeInTheDocument();
	});
});

const personBox = () => testPage.getByRole('searchbox', { name: 'Find a person by name' });

describe('finding a person by name', () => {
	const many = Array.from({ length: 11 }, (_, index) => ({
		...ownerMember,
		staffId: `staff-${index}`,
		name: `Person ${String.fromCodePoint(65 + index)}`
	}));

	it('is not offered for ten or fewer', async () => {
		await setup({ roster: { members: many.slice(0, 10), invitations: [] } });

		await expect.element(testPage.getByRole('link', { name: 'Person A' })).toBeVisible();
		await expect.element(personBox()).not.toBeInTheDocument();
	});

	it('narrows the people as a name is typed, and announces the count', async () => {
		await setup({ roster: { members: many, invitations: [] } });

		await personBox().fill('person c');

		await expect.element(testPage.getByRole('link', { name: 'Person D' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'Person C' })).toBeVisible();
		await expect.element(testPage.getByRole('status').getByText('1 person')).toBeInTheDocument();
	});

	it('says no one matches, and brings everyone back from either clear control', async () => {
		await setup({ roster: { members: many, invitations: [] } });

		for (const control of ['first', 'last'] as const) {
			await personBox().fill('zzz');
			await expect.element(testPage.getByRole('status').getByText('No one matches')).toBeInTheDocument();
			await testPage.getByRole('button', { name: 'Clear search' })[control]().click();
			await expect.element(personBox()).toHaveValue('');
			await expect.element(testPage.getByRole('status').getByText('11 people')).toBeInTheDocument();
		}
	});
});
