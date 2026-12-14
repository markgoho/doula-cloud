import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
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
import { fixture, noNpiRoster, roster } from './page.fixture.js';
import { goto, pageState } from '#testing/routePage.js';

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

const apiFetchWithSession = vi.hoisted(() => vi.fn());
// The real `apiErrorMessage` reads a refusal's `{code, message}` envelope
// (docs/api-design.md section 7); it is imported from the leaf module it
// lives in so the whole of `api.ts`, and Firebase with it, stays out.
vi.mock('#lib/api.js', async () => ({
	apiFetchWithSession,
	...(await vi.importActual<typeof import('#lib/apiErrorMessage.js')>('#lib/apiErrorMessage.js'))
}));

function textResponse(message: string): Response {
	return jsonResponse({ code: 'FAILED_PRECONDITION', message }, 403);
}

const { members } = roster;
const invitations = roster.invitations.items;
const [ownerMember, contractorMember] = members;
const [liveInvitation, lapsedInvitation] = invitations;

interface MockOptions {
	roster?: { members: typeof members; invitations: typeof invitations };
	listOk?: boolean;
	// What a refused roster read answers with, in place of the 403; an
	// Error is a read that never reached the server.
	listResponse?: Response | Error;
	revokeResponse?: Response;
}

// The API double is stateful: a successful revoke changes what the next
// roster read returns, so a test can assert on the screen the Owner ends
// up looking at rather than on the request that got her there.
function mockApi({ roster = { members, invitations }, listOk = true, listResponse, revokeResponse }: MockOptions = {}) {
	const state = structuredClone(roster);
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

/*
 * Scoped to the second .table-view, not an unscoped getByText: DataTable
 * renders rowActions.content once per tree (#508, ADR-0024), so a Badge
 * living inside a row's actions exists twice -- once in the <table>, once
 * in the record view -- and getByText matches DOM text regardless of
 * which tree CSS hides. The same sanctioned querySelector exception
 * DataTable.svelte.spec.ts uses. Members render before Pending
 * invitations, so index order is the DOM's own.
 */
function invitationsTable() {
	return testPage.elementLocator(document.querySelectorAll('.table-view')[1]!);
}

// Where an element's words start, apart from the box that holds them.
function wordsLeft(element: Element) {
	const range = document.createRange();
	range.selectNodeContents(element);
	return range.getBoundingClientRect().left;
}

async function setup(options: MockOptions = {}) {
	// Wide enough that every DataTable draws its <table>, which is what
	// the cell and row assertions below are about.
	await testPage.viewport(3200, 800);
	mockApi(options);
	await render(Page, {});
	// The roster arrives from onMount; several tests read the DOM
	// synchronously, so the wait belongs here. Skipped when the load is
	// meant to fail, since then this heading never renders.
	if (options.listOk !== false) {
		await expect.element(testPage.getByRole('heading', { name: 'Pending invitations' })).toBeVisible();
	}
}

// "Revoke" alone doesn't say which invitation it acts on (#515); the
// address is a sibling joined by aria-describedby, so no accessible query
// names it directly.
function describedByText(button: ReturnType<typeof testPage.getByRole>): string {
	const describedBy = button.element().getAttribute('aria-describedby') ?? '';
	return document.querySelector(`#${describedBy}`)?.textContent ?? '';
}

describe('staff screen', () => {
	it('never scrolls the document sideways at 320px (#508)', async () => {
		await setup();
		await testPage.viewport(320, 800);

		await expect.element(testPage.getByRole('heading', { name: 'Members' })).toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	// The first column's edge is one rule for every list: a Member's name starts
	// where the page title does, as a Client's name does on the Clients list.
	it('starts the member names where the page title starts', async () => {
		await setup();

		const title = wordsLeft(testPage.getByRole('heading', { level: 1 }).element());
		const name = wordsLeft(testPage.getByRole('link', { name: contractorMember!.name, exact: true }).first().element());
		expect(Math.abs(name - title), `title ${title}, name ${name}`).toBeLessThanOrEqual(1);
	});

	it('lists members with their roles and employment type', async () => {
		await setup();

		await expect.element(testPage.getByRole('cell', { name: ownerMember!.email })).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'Owner, Admin' })).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'No roles yet' })).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'Contractor' }).first()).toBeVisible();
	});

	it('says in words which Doula has no NPI on file, and marks no one else', async () => {
		await setup({ roster: { members: noNpiRoster.members, invitations } });

		await expect.element(testPage.getByRole('cell', { name: 'Doula, no NPI on file' })).toBeVisible();
		const doulaRows = testPage.getByRole('row').filter({ hasText: 'Marguerite' });
		await expect.element(doulaRows.getByRole('cell', { name: 'Doula', exact: true }).first()).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'Owner, Admin' })).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'No roles yet' })).toBeVisible();
		expect(document.body.textContent?.match(/no NPI on file/g)).toHaveLength(2);
	});

	// #2041: a member row is facts and one link, the name, to that Staff
	// member's own page. Nothing in the row is a control.
	it("links each member's name to that Staff member's page, and puts no control in a member row", async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: contractorMember!.name, exact: true }).first())
			.toHaveAttribute('href', `/practices/practice-1/staff/${contractorMember!.staffId}`);
		const memberRows = testPage
			.getByRole('row')
			.filter({ hasText: ownerMember!.email });
		await expect.element(memberRows.first()).toBeVisible();
		expect(memberRows.first().getByRole('button').elements()).toHaveLength(0);
	});

	// #2041: a removal on a Staff member's page lands here and says so.
	it('says what the removal that led here did, before the title', async () => {
		goto.mockImplementationOnce(async () => {
			await setup();
		});

		await gotoWithOutcome(fixture.url, `${ownerMember!.name} was removed from this Practice.`);

		const message = testPage.getByRole('status').filter({ hasText: 'was removed from this Practice.' });
		await expect.element(message).toBeVisible();
		await expect.element(message).toHaveFocus();
	});

	it('lists pending invitations as their own group, apart from the members (#261)', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('rowheader', { name: liveInvitation!.address, exact: true }))
			.toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'doula' })).toBeVisible();
	});

	it('flags an invitation whose email could not be delivered (#339)', async () => {
		await setup();

		const flags = invitationsTable().getByText('Email could not be delivered');
		await expect.element(flags).toBeVisible();
		expect(flags.elements()).toHaveLength(1);
		// A failed delivery is an error, not a warning that someone owes.
		await expect.element(flags).toHaveClass('error');
	});

	it('flags a lapsed invitation instead of hiding it (#291)', async () => {
		await setup();

		await expect.element(invitationsTable().getByText('Expired — invite again or revoke')).toBeVisible();
	});

	it('shows both empty messages when nobody is here and nobody is invited', async () => {
		await setup({ roster: { members: [], invitations: [] } });

		await expect.element(testPage.getByText('No Staff yet.')).toBeVisible();
		await expect.element(testPage.getByText('No pending invitations.')).toBeVisible();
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

		await testPage.getByRole('button', { name: 'Revoke' }).first().click();
		const dialog = testPage.getByRole('dialog', { name: 'Revoke invitation' });
		await dialog.getByRole('button', { name: 'Revoke invitation' }).click();

		await expect.element(testPage.getByRole('rowheader', { name: liveInvitation!.address })).not.toBeInTheDocument();
		await expect
			.element(testPage.getByRole('rowheader', { name: lapsedInvitation!.address, exact: true }))
			.toBeVisible();
	});

	it('shows a per-row error notice when revoking fails', async () => {
		await setup({ revokeResponse: textResponse('no pending invitation found at this practice') });

		await testPage.getByRole('button', { name: 'Revoke' }).first().click();
		const dialog = testPage.getByRole('dialog', { name: 'Revoke invitation' });
		await dialog.getByRole('button', { name: 'Revoke invitation' }).click();

		await expect.element(invitationsTable().getByText('no pending invitation found at this practice')).toBeVisible();
	});

	it("names each invitation row's Revoke button by its address (#515)", async () => {
		await setup();

		const revoke = testPage.getByRole('button', { name: 'Revoke' });
		expect(describedByText(revoke.first())).toBe(liveInvitation!.address);
		expect(describedByText(revoke.nth(1))).toBe(lapsedInvitation!.address);
	});

	// #666: every id in a row's actions is emitted twice, once per
	// DataTable tree, and `describedByText` resolves the way the browser
	// does -- first match in tree order.
	it('emits no duplicate id across both DataTable trees', async () => {
		await setup();

		expect(document.querySelectorAll('[id]').length).toBeGreaterThan(0);
		expect(findDuplicateIds(document)).toEqual([]);
	});
});
