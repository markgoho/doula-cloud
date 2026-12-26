import { createRawSnippet, tick } from 'svelte';
import { page } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { SignOutOutcome } from '#lib/signOut.js';
import { jsonResponse } from '#lib/testResponse.js';
import { heldReadState } from '#lib/heldReads.svelte.js';
import { forgetSignal, noteNoSignal, noteSignal } from '#lib/signalState.svelte.js';
import { didSendUnsent, forgetUnsentWrites, unsentState, type UnsentWrite } from '#lib/unsentWrites.svelte.js';
import Layout from './+layout.svelte';
import '#lib/styles/app.css';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// Mutable rather than a fixed literal: the layout skips the push
// unregister on a screen with no Practice in its route, and the nav marks
// the current section off the pathname, so both need to move per test.
// `data` carries what practices/[practiceId]/+layout.ts's `load` resolved
// (#835) -- the roles that decide how many nav items there are, no
// longer a second fetch this component makes itself.
const pageState = vi.hoisted(() => ({
	params: {} as { practiceId?: string },
	url: new URL('http://localhost/practices/practice-1'),
	data: {} as Record<string, unknown>,
	// Read by FeedbackForm.svelte via appState.svelte.js's route getter
	// (#1527) -- unused by anything else this layout renders.
	route: { id: '/practices/[practiceId]' } as { id: string | null }
}));
vi.mock('$app/state', () => ({ page: pageState }));

const goto = vi.hoisted(() => vi.fn());
const invalidate = vi.hoisted(() => vi.fn());
const invalidateAll = vi.hoisted(() => vi.fn());
// #2755: the layout forgets a record's origin list after a navigation away
// from a record; the mock keeps the callback for a test to call.
const afterNavigateCallbacks = vi.hoisted(() => [] as ((navigation: { to: { url: URL } }) => void)[]);
vi.mock('$app/navigation', () => ({
	goto,
	invalidate,
	invalidateAll,
	beforeNavigate: vi.fn(),
	afterNavigate: (callback: (navigation: { to: { url: URL } }) => void) => {
		afterNavigateCallbacks.push(callback);
	}
}));

vi.mock('#lib/unsentWrites.svelte.js', { spy: true });

const signOutTo = vi.hoisted(() => vi.fn<() => Promise<SignOutOutcome>>());
vi.mock('#lib/signOutTo.js', () => ({ signOutTo }));

// One read left in the component itself: `/api/staff/session` for the
// person behind the avatar menu and the Memberships behind the Practice
// switcher.
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const ONE_MEMBERSHIP = [
	{ practiceId: 'practice-1', practiceName: 'Riverside Doula Collective', roles: ['owner'], employmentType: 'employee' }
];

interface SetupOptions {
	outcome?: SignOutOutcome;
	routeParameters?: { practiceId?: string };
	pathname?: string;
	routeId?: string;
	roles?: string[];
	isContractor?: boolean;
	hasPracticeSession?: boolean;
	hasClients?: boolean;
	hasOtherDoulas?: boolean;
	hasOtherStaff?: boolean;
	staffSessionRefuses?: boolean;
	isStaffSessionLost?: boolean;
	isSessionRefused?: boolean;
	pendingDeletion?: boolean;
	memberships?: { practiceId: string; practiceName: string; roles: string[]; employmentType?: string }[];
}

function moveTo(path: string): void {
	history.replaceState(history.state, '', path);
	for (const callback of afterNavigateCallbacks) callback({ to: { url: new URL(location.href) } });
}

const noSignal = () => page.getByText('No signal');

async function setup({
	outcome = { ok: true },
	routeParameters = { practiceId: 'practice-1' },
	pathname = '/practices/practice-1',
	routeId = '/practices/[practiceId]',
	roles = ['owner'],
	isContractor = false,
	hasPracticeSession = true,
	hasClients,
	hasOtherDoulas,
	hasOtherStaff,
	staffSessionRefuses = false,
	isStaffSessionLost = false,
	isSessionRefused = false,
	pendingDeletion,
	memberships = ONE_MEMBERSHIP
}: SetupOptions = {}) {
	// Pinned wide: the shell keeps both navs in the document with one
	// display:none, so which nav is reachable is a fact about the viewport.
	// The narrow bar and its More drawer are StaffShell's own spec's business.
	await page.viewport(1440, 900);
	pageState.params = routeParameters;
	pageState.route = { id: routeId };
	pageState.url = new URL(`http://localhost${pathname}`);
	pageState.data = hasPracticeSession
		? {
				session: {
					practiceId: routeParameters.practiceId ?? '',
					practiceName: 'Riverside Doula Collective',
					roles,
					isContractor,
					timezone: 'America/New_York',
					...(hasClients !== undefined && { hasClients }),
					...(hasOtherDoulas !== undefined && { hasOtherDoulas }),
					...(hasOtherStaff !== undefined && { hasOtherStaff }),
					...(pendingDeletion !== undefined && { pendingDeletion })
				},
				...(isSessionRefused && { sessionRefused: true })
			}
		: {};
	goto.mockReset();
	signOutTo.mockReset();
	signOutTo.mockResolvedValue(outcome);
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockResolvedValue(
		jsonResponse({ name: 'Mark Goho', firstName: 'Mark', lastName: 'Goho', email: 'mark@example.test', memberships }, staffSessionRefuses ? 403 : 200)
	);
	if (isStaffSessionLost) apiFetchWithSession.mockRejectedValue(new TypeError('lost'));
	await render(Layout, {
		children: createRawSnippet(() => ({ render: () => '<p>staff child content</p>' }))
	});
	return { avatar: page.getByRole('button', { name: 'Your account, Mark Goho' }) };
}

const SCREEN = '/practices/[practiceId]/invoices';
const OPENS_NEW_TAB = 'Help (opens in new tab)';

describe('Help in the account menu (#4676)', () => {
	it.each([
		{ who: 'an Owner who works alone', session: { roles: ['owner', 'admin', 'doula'], hasOtherStaff: false }, reader: 'work-alone' },
		{ who: "a team's Owner", session: { roles: ['owner'], hasOtherStaff: true }, reader: 'run-a-team' },
		{ who: "a team's Admin", session: { roles: ['admin'], hasOtherStaff: true }, reader: 'run-a-team' },
		{ who: 'an employed doula', session: { roles: ['doula'], hasOtherStaff: true }, reader: 'on-a-team' },
		{ who: 'a contractor', session: { roles: ['doula'], isContractor: true, hasOtherStaff: true }, reader: 'contractor' }
	])('opens the $reader version of the same screen for $who', async ({ session, reader }) => {
		await setup({ ...session, routeId: SCREEN });

		await openAvatarMenu();

		await expect.element(page.getByRole('link', { name: OPENS_NEW_TAB })).toHaveAttribute('href', `https://doula.cloud/help/${reader}/invoices`);
	});

	it('goes by the Membership where no Practice session loaded', async () => {
		await setup({ hasPracticeSession: false, routeId: SCREEN, memberships: [{ ...defined(ONE_MEMBERSHIP[0]), roles: ['doula'], employmentType: 'contractor' }] });

		await openAvatarMenu();

		await expect.element(page.getByRole('link', { name: OPENS_NEW_TAB })).toHaveAttribute('href', 'https://doula.cloud/help/contractor/invoices');
	});
});

async function openAvatarMenu() {
	await page.getByRole('button', { name: 'Your account, Mark Goho' }).click();
	return page.getByRole('button', { name: 'Sign out' });
}

describe('Staff authenticated layout', () => {
	it('renders its children', async () => {
		await setup();

		await expect.element(page.getByText('staff child content')).toBeVisible();
	});

	// #3226: a refused Practice session read leaves the page drawn below.
	describe('when the Practice session read is refused', () => {
		it('draws the page, says what could not be loaded, and reads the session again on Try again', async () => {
			await setup({ isSessionRefused: true });

			await expect.element(page.getByText('staff child content')).toBeVisible();
			await expect.element(page.getByRole('alert')).toHaveTextContent("We couldn't load this Practice's details.");
			await page.getByRole('button', { name: 'Try again' }).click();
			expect(invalidate).toHaveBeenCalledWith('practice:session');
		});

		it('says nothing when the read was answered', async () => {
			await setup();

			await expect.element(page.getByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
		});
	});

	describe('with no signal', () => {
		const SAVED_AT = Date.UTC(2026, 11, 23, 19, 14);

		afterEach(() => forgetSignal());

		it('says so once, and when what is shown was saved', async () => {
			await setup();
			await expect.element(noSignal()).not.toBeInTheDocument();

			noteNoSignal(SAVED_AT);
			noteNoSignal(SAVED_AT + 1000);

			await expect.element(noSignal()).toBeVisible();
			await expect.element(page.getByText(/^Saved .*2:14pm$/)).toBeVisible();
		});

		it('says nothing over a screen the device answered nothing of', async () => {
			await setup();

			noteNoSignal();

			await expect.element(noSignal()).not.toBeInTheDocument();
		});

		it('takes the time away on the next page, and leaves that there is no signal', async () => {
			await setup();
			noteNoSignal(SAVED_AT);
			await expect.element(page.getByText(/^Saved /)).toBeVisible();

			const address = location.href;
			moveTo(`${location.pathname}?tab=visits`);
			await expect.element(page.getByText(/^Saved /)).toBeVisible();
			moveTo('/practices/practice-1');

			await expect.element(page.getByText(/^Saved /)).not.toBeInTheDocument();
			await expect.element(noSignal()).toBeVisible();
			history.replaceState(history.state, '', address);
		});

		it('reads the page again once the signal is back, and who is signed in where that was never answered', async () => {
			await setup({ isStaffSessionLost: true });
			noteNoSignal(SAVED_AT);
			await expect.element(noSignal()).toBeVisible();
			const asked = apiFetchWithSession.mock.calls.length;

			noteSignal();

			await expect.element(noSignal()).not.toBeInTheDocument();
			expect(invalidateAll).toHaveBeenCalledOnce();
			expect(apiFetchWithSession).toHaveBeenCalledTimes(asked + 1);
		});
	});

	describe('with something not sent yet (#1933)', () => {
		afterEach(() => {
			forgetSignal();
			forgetUnsentWrites();
		});

		it('says how many, and leads to them', async () => {
			await setup();
			unsentState.writes = [{ id: 'write:1' }, { id: 'write:2' }, { id: 'write:3', sent: { turn: 1, answer: {} } }] as UnsentWrite[];

			await expect
				.element(page.getByRole('link', { name: '2 not sent yet' }))
				.toHaveAttribute('href', '/practices/practice-1/not-sent');
		});

		it('sends at once what was kept behind others while the service answers, and not with no signal', async () => {
			vi.mocked(didSendUnsent).mockResolvedValue(true);
			await setup();
			vi.mocked(didSendUnsent).mockClear();
			noteNoSignal();
			unsentState.kept += 1;
			await tick();
			expect(didSendUnsent).not.toHaveBeenCalled();

			noteSignal();
			unsentState.kept += 1;
			await vi.waitFor(() => expect(didSendUnsent).toHaveBeenCalledOnce());
		});

		it('knows who writes', async () => {
			await setup();
			await vi.waitFor(() => expect(unsentState.writer?.name).toBe('Mark Goho'));
		});
	});

	it('gives the page a main landmark for the skip link to target', async () => {
		await setup();

		await expect.element(page.getByRole('main')).toBeVisible();
	});

	it('puts a skip link ahead of the nav, because seven items is a bypass block', async () => {
		await setup();

		await expect
			.element(page.getByRole('link', { name: 'Skip to main content' }))
			.toHaveAttribute('href', '#main');
	});

	it('signs out of the current Practice and lands on the Staff login screen', async () => {
		await setup();

		const signOutButton = await openAvatarMenu();
		await signOutButton.click();

		expect(signOutTo).toHaveBeenCalledWith('/(signed-out)/login', { pushOwner: { practiceId: 'practice-1' } });
	});

	it('signs out without an unregister when the route carries no Practice', async () => {
		await setup({ routeParameters: {}, pathname: '/account' });

		const signOutButton = await openAvatarMenu();
		await signOutButton.click();

		expect(signOutTo).toHaveBeenCalledWith('/(signed-out)/login', { pushOwner: undefined });
	});

	it('stays put and reports a sign-out that failed', async () => {
		await setup({ outcome: { ok: false, message: 'Sign-out failed.' } });

		const signOutButton = await openAvatarMenu();
		await signOutButton.click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('Sign-out failed.');
		expect(goto).not.toHaveBeenCalled();
	});
});

// #3603: what was held, and the Practice session read once per Practice.
describe('a page drawn from what was held', () => {
	it('says the page may be out of date after a refresh failed, until the next move', async () => {
		heldReadState.isOutOfDate = true;
		await setup();

		await expect.element(page.getByRole('status').filter({ hasText: "This page may be out of date. It couldn't be refreshed." })).toBeVisible();
		for (const callback of afterNavigateCallbacks) callback({ to: { url: new URL('http://localhost/practices/practice-1/clients') } });
		await expect.element(page.getByText('This page may be out of date.')).not.toBeInTheDocument();
	});

	it('reads the Practice session again after a write', async () => {
		await setup();
		invalidate.mockReset();

		heldReadState.writes += 1;

		await vi.waitFor(() => expect(invalidate).toHaveBeenCalledWith('practice:session'));
	});

	it('sends a move inside a Practice mid-deletion to its deletion screen', async () => {
		await setup({ pendingDeletion: true, pathname: '/practices/practice-1/clients' });

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-1/settings/delete', { replaceState: true }));
	});

	it('leaves a move inside a Practice where it is otherwise', async () => {
		await setup({ pathname: '/practices/practice-1/clients' });

		expect(goto).not.toHaveBeenCalled();
	});
});

describe('the nav', () => {
	it.each([
		'Overview',
		'Clients',
		'Schedule',
		'On call',
		'All Invoices',
		'All Contracts',
		'Staff',
		'Offers',
		'Settings'
	])(
		'offers %s to an Owner',
		async (label) => {
			await setup({ roles: ['owner'] });

			await expect.element(page.getByRole('link', { name: label, exact: true })).toBeVisible();
		}
	);

	/*
	 * The drawing (#431) shows an Owner's bar. `GET .../billing` and
	 * `GET .../staff` are `ownerAndAdmin` on the BFF, so offering a Doula
	 * those would be a promise the endpoint refuses -- the same rule
	 * #423 applied to the landing page's rail.
	 */
	it.each(['Staff'])('hides %s from a Doula', async (label) => {
		await setup({ roles: ['doula'] });

		await expect.element(page.getByRole('link', { name: label, exact: true })).not.toBeInTheDocument();
	});

	it.each(['All Invoices', 'Staff'])('hides %s from a contractor Doula', async (label) => {
		await setup({ roles: ['doula'], isContractor: true });

		await expect.element(page.getByRole('link', { name: label, exact: true })).not.toBeInTheDocument();
	});

	it.each([
		['a Doula', false],
		['a contractor Doula', true]
	])('offers Contracts to %s', async (_who, isContractor) => {
		await setup({ roles: ['doula'], isContractor });

		await expect.element(page.getByRole('link', { name: 'All Contracts', exact: true })).toBeVisible();
	});

	// ADR-0008: an employed Doula reads Invoice history; the Credit balance stays Owner and Admin (#2846).
	it('offers Invoices to an employed Doula', async () => {
		await setup({ roles: ['doula'], isContractor: false });

		await expect.element(page.getByRole('link', { name: 'All Invoices', exact: true })).toBeVisible();
	});

	it.each([
		['an Admin', ['admin'], false],
		['a contractor who is also an Owner', ['doula', 'owner'], true]
	])('offers Invoices to %s', async (_who, roles, isContractor) => {
		await setup({ roles, isContractor });

		await expect.element(page.getByRole('link', { name: 'All Invoices', exact: true })).toBeVisible();
	});

	it.each([
		['employee', true],
		['contractor', false]
	])('where no Practice session loaded, reads a %s Membership for Invoices (offered: %s)', async (employmentType, offered) => {
		await setup({
			hasPracticeSession: false,
			memberships: [{ ...defined(ONE_MEMBERSHIP[0]), roles: ['doula'], employmentType }]
		});

		await expect.element(page.getByRole('link', { name: 'Offers', exact: true })).toBeVisible();
		expect(page.getByRole('link', { name: 'All Invoices', exact: true }).elements()).toHaveLength(offered ? 1 : 0);
	});

	it.each(['Overview', 'Clients', 'Schedule', 'On call', 'Offers', 'Settings'])(
		'still offers %s to a Doula',
		async (label) => {
			await setup({ roles: ['doula'] });

			await expect.element(page.getByRole('link', { name: label, exact: true })).toBeVisible();
		}
	);

	it('keeps the admin-only items hidden while no session of either kind has said what she holds', async () => {
		await setup({ hasPracticeSession: false, staffSessionRefuses: true });

		await expect.element(page.getByRole('link', { name: 'Overview', exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Staff', exact: true })).not.toBeInTheDocument();
	});

	// A URL that matches no route never runs [practiceId]/+layout.ts, so
	// Page not found had an Owner's bar shrink to a Doula's.
	it("draws an Owner's bar from her Membership where no Practice session loaded", async () => {
		await setup({ hasPracticeSession: false, pathname: '/practices/practice-1/nope' });

		await expect.element(page.getByRole('link', { name: 'Staff', exact: true })).toBeVisible();
	});

	it('marks the current section, and marks it with more than color', async () => {
		await setup({ pathname: '/practices/practice-1/clients/new' });

		await expect
			.element(page.getByRole('link', { name: 'Clients', exact: true }).first())
			.toHaveAttribute('aria-current', 'page');
	});

	/*
	 * Overview is the only exact match. Every other section is a prefix, so
	 * a Client's own screen still marks Clients -- but /practices/[id]/staff
	 * must not also light up Overview, which a prefix rule would do.
	 */
	it.each([
		['an employed Doula', ['doula'], false, undefined, true],
		['a Doula at a Practice with no other Doula', ['doula'], false, false, false],
		['a contractor Doula', ['doula'], true, undefined, false],
		['an Owner who is a Doula', ['owner', 'doula'], false, undefined, false],
		['an Admin', ['admin'], false, undefined, false],
		['an Owner', ['owner'], false, undefined, false]
	])('opens Clients, Schedule, On call and Contracts for %s on Mine: %s', async (_who, roles, isContractor, hasOtherDoulas, onMine) => {
		await setup({ roles, isContractor, hasOtherDoulas });

		const suffix = onMine ? '?mine=true' : '';
		await expect
			.element(page.getByRole('link', { name: 'Clients', exact: true }).first())
			.toHaveAttribute('href', `/practices/practice-1/clients${suffix}`);
		await expect
			.element(page.getByRole('link', { name: 'Schedule', exact: true }).first())
			.toHaveAttribute('href', `/practices/practice-1/schedule${suffix}`);
		await expect
			.element(page.getByRole('link', { name: 'On call', exact: true }).first())
			.toHaveAttribute('href', `/practices/practice-1/on-call${suffix}`);
		await expect
			.element(page.getByRole('link', { name: 'All Contracts', exact: true }).first())
			.toHaveAttribute('href', `/practices/practice-1/contracts${suffix}`);
	});

	it('marks Schedule current when the address says Mine', async () => {
		await setup({ roles: ['doula'], pathname: '/practices/practice-1/schedule?mine=true' });

		await expect
			.element(page.getByRole('link', { name: 'Schedule', exact: true }).first())
			.toHaveAttribute('aria-current', 'page');
	});

	it('marks Clients on an Engagement record, its Birth Plan page included', async () => {
		await setup({ pathname: '/practices/practice-1/engagements/e1/birth-plan' });

		await expect
			.element(page.getByRole('link', { name: 'Clients', exact: true }).first())
			.toHaveAttribute('aria-current', 'page');
	});

	it('does not mark Overview current on a screen below it', async () => {
		await setup({ pathname: '/practices/practice-1/staff' });

		await expect
			.element(page.getByRole('link', { name: 'Overview', exact: true }).first())
			.not.toHaveAttribute('aria-current');
	});
});

/*
 * #2183 (TB-G10): a Practice with no Client yet is offered only the
 * sections that hold something before one exists. The six that list the
 * Practice's work with Clients wait for the first Client;
 * Staff (the roster, TB-G7) and Settings (the setup and
 * the exit acts, TB-G5) stay.
 */
describe('the nav on a Practice with no Client', () => {
	it.each(['Overview', 'Staff', 'Settings'])('still offers %s to an Owner', async (label) => {
		await setup({ roles: ['owner'], hasClients: false });

		await expect.element(page.getByRole('link', { name: label, exact: true })).toBeVisible();
	});

	it.each(['Clients', 'Schedule', 'On call', 'All Invoices', 'All Contracts', 'Offers'])(
		'leaves %s out until the first Client',
		async (label) => {
			await setup({ roles: ['owner'], hasClients: false });

			await expect.element(page.getByRole('link', { name: label, exact: true })).not.toBeInTheDocument();
		}
	);

	it("keeps a Doula's bar role-scoped: Overview and Settings only", async () => {
		await setup({ roles: ['doula'], hasClients: false });

		await expect.element(page.getByRole('link', { name: 'Overview', exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Settings', exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Staff', exact: true })).not.toBeInTheDocument();
		await expect.element(page.getByRole('link', { name: 'Clients', exact: true })).not.toBeInTheDocument();
	});

	/*
	 * The bar always shows where she is: on the first Client's own intake
	 * the Clients section is drawn, and marked current, though the
	 * Practice has none yet.
	 */
	it('draws a waiting section while she is inside it, marked current', async () => {
		await setup({ roles: ['owner'], hasClients: false, pathname: '/practices/practice-1/clients/new' });

		await expect
			.element(page.getByRole('link', { name: 'Clients', exact: true }).first())
			.toHaveAttribute('aria-current', 'page');
		await expect.element(page.getByRole('link', { name: 'Schedule', exact: true })).not.toBeInTheDocument();
	});

	it('offers every section once the Practice has a Client', async () => {
		await setup({ roles: ['owner'], hasClients: true });

		await expect.element(page.getByRole('link', { name: 'Offers', exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Schedule', exact: true })).toBeVisible();
	});
});

describe('the Offers section (#3129)', () => {
	it('is left out where nobody else is on Staff', async () => {
		await setup({ roles: ['owner', 'admin', 'doula'], hasClients: true, hasOtherStaff: false });

		await expect.element(page.getByRole('link', { name: 'Schedule', exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Offers', exact: true })).not.toBeInTheDocument();
	});

	it('is drawn once someone else is on Staff', async () => {
		await setup({ roles: ['owner', 'admin', 'doula'], hasClients: true, hasOtherStaff: true });

		await expect.element(page.getByRole('link', { name: 'Offers', exact: true })).toBeVisible();
	});
});

describe('the avatar menu', () => {
	it('names the person and the account she is signed in as', async () => {
		await setup();

		await openAvatarMenu();

		// `.first()`: the bar renders the avatar menu three times -- wide,
		// narrow and inside the sheet -- with two of the three display:none.
		await expect.element(page.getByText('mark@example.test').first()).toBeVisible();
	});

	/*
	 * The drawing showed identity and Sign out alone. /account is the one
	 * screen where a Doula corrects her own work state (#437), and with the
	 * temporary header of links gone this menu is the only chrome that
	 * reaches it -- so it is here, deliberately, and for the drawing's own
	 * stated principle: the person, never the Practice.
	 */
	it('reaches the account screen', async () => {
		await setup();

		await openAvatarMenu();

		await expect
			.element(page.getByRole('link', { name: 'Account', exact: true }))
			.toHaveAttribute('href', '/account');
	});

	it('holds the 44px and nothing else until the session lands', async () => {
		await setup({ staffSessionRefuses: true });

		await expect
			.element(page.getByRole('button', { name: /Your account/ }))
			.not.toBeInTheDocument();
	});
});

const isFeedback = (call: unknown[]) => call[0] === '/api/staff/feedback';

async function sentFeedbackInit(): Promise<RequestInit> {
	await expect.poll(() => apiFetchWithSession.mock.calls.some((call) => isFeedback(call))).toBe(true);
	return (apiFetchWithSession.mock.calls.find((call) => isFeedback(call)) as [string, RequestInit])[1];
}

describe('the Feedback drawer (#1527, #3025)', () => {
	it('draws no Beta bar on any screen this layout wraps', async () => {
		await setup();

		await expect.element(page.getByText('Beta', { exact: true })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: /Your account/ })).toBeVisible();
	});

	it('opens from the avatar menu, and Close returns focus to the avatar', async () => {
		await setup();
		const avatar = page.getByRole('button', { name: /Your account/ });

		await avatar.click();
		await page.getByRole('button', { name: 'Tell us what you think' }).click();
		await expect.element(page.getByRole('dialog', { name: 'Send feedback to DoulaCloud' })).toBeVisible();
		await page.getByRole('button', { name: 'Close' }).click();

		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		await expect.element(avatar).toHaveFocus();
	});

	it("posts a send to /api/staff/feedback with the route's own practiceId, and shows a Notice in the drawer", async () => {
		await setup({ routeParameters: { practiceId: 'practice-1' }, pathname: '/practices/practice-1' });

		await page.getByRole('button', { name: /Your account/ }).click();
		await page.getByRole('button', { name: 'Tell us what you think' }).click();
		await page.getByLabelText("Something isn't working").click();
		await page.getByRole('button', { name: 'Send feedback' }).click();

		const init = await sentFeedbackInit();
		expect(JSON.parse(init.body as string)).toMatchObject({ kind: 'not_working', practiceId: 'practice-1' });
		await expect.element(page.getByRole('dialog').getByText('Feedback sent.', { exact: false })).toBeVisible();
	});
});

describe('the Practice switcher', () => {
	it('names the Practice without a menu when there is only one', async () => {
		await setup();

		await expect.element(page.getByText('Riverside Doula Collective').first()).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: /Riverside Doula Collective/ }))
			.not.toBeInTheDocument();
	});

	it('lists one row per Membership, with the roles and employment type at each (#2266)', async () => {
		await setup({
			memberships: [
				...ONE_MEMBERSHIP,
				{ practiceId: 'practice-2', practiceName: 'Finger Lakes Birth Support', roles: ['doula'], employmentType: 'contractor' }
			]
		});

		await page.getByRole('button', { name: /Riverside Doula Collective/ }).first().click();

		await expect
			.element(page.getByRole('link', { name: 'Finger Lakes Birth Support' }).first())
			.toHaveAttribute('href', '/practices/practice-2');
		await expect.element(page.getByText('Doula, contractor', { exact: true }).first()).toBeVisible();
	});
});
