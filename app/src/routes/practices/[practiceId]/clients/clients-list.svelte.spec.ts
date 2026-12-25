import { page as testPage, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { SvelteURL } from 'svelte/reactivity';
import { cleanup, render } from 'vitest-browser-svelte';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './+page.svelte';
import { defined } from '#testing/defined.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { goto, invalidate, pageState } from '#testing/routePage.js';
import { snapshot } from '$app/navigation';
import type { ListReturn } from '#lib/listReturn.js';
import { practiceSession, toApiResponder, toPageState } from '../../../routeFixture.js';
import { clients, fixture, typical } from './page.fixture.js';
import { ENTER_FROM_DAY, ENTER_TO_DAY, TO_BEFORE_FROM } from '#lib/dayRange.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The Clients list's content and the `page` it reads both come from the
 * route's own fixture (#596): what this spec asserts on and what the
 * continuum sweep measures are one description. `pageState.url` is a real
 * `URL`, so a test sets a filter on it before `render()`.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));
class HistoryState {
	clientsName = $state<string>();
	clientsPages = $state<number>();
}
const historyState = new HistoryState();
pageState.state = historyState;

const replaceState = vi.hoisted(() => vi.fn());
type Move = { from?: { route: { id: string }; url: URL } };
const navigation = vi.hoisted(() => {
	const befores: ((leaving?: { to: { url: URL } }) => void)[] = [];
	return {
		onMove: undefined as ((move: Move) => void) | undefined,
		befores,
		onBefore: (leaving?: { to: { url: URL } }) => {
			for (const before of befores) before(leaving ?? ({} as never));
		}
	};
});
vi.mock('$app/navigation', async () => ({
	...(await import('#testing/routePage.js')),
	replaceState,
	snapshot: vi.fn(),
	beforeNavigate: (callback: (leaving?: { to: { url: URL } }) => void) => {
		navigation.befores.push(callback);
	},
	afterNavigate: (callback: (move: Move) => void) => {
		navigation.onMove = callback;
	}
}));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// The Name field is drawn by the list's length, which this file's fixtures are short of.
const searchGate = vi.hoisted(() => ({ isHeldOpen: true }));
vi.mock('#lib/listSearch.js', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/listSearch.js')>();
	return { ...original, isSearchShown: (input: Parameters<typeof original.isSearchShown>[0]) => searchGate.isHeldOpen || original.isSearchShown(input) };
});

const practiceId = defined(fixture.params['practiceId']);
const clientAt = (index: number) => defined(clients[index]);
const base = `/practices/${practiceId}/clients`;
const cameFrom = (route: 'clients/[clientId]' | 'engagements/[engagementId]', id: string) => ({
	from: { route: { id: `/practices/[practiceId]/${route}` }, url: new URL(`https://example.test/practices/${practiceId}/${route.split('/', 1)[0]}/${id}`) }
});
const noName = { state: { clientsName: '' } };
const keptPlace = () => vi.mocked(snapshot).mock.calls.at(-1)![0] as { capture: () => ListReturn; restore: (held: ListReturn) => void };

const textResponse = (body: string) => jsonResponse(body, 403);

const cursorOf = (init?: RequestInit) => (init ? String((sentJson(init) as { cursor: string }).cursor) : '');

function requestUrls(): string[] {
	return apiFetchWithSession.mock.calls.map((call) => String(call[0]));
}

beforeEach(() => {
	pageState.url = new SvelteURL(fixture.url);
	apiFetchWithSession.mockReset();
	goto.mockReset();
	navigation.befores.length = 0;
	vi.mocked(snapshot).mockClear();
	replaceState.mockReset();
	replaceState.mockImplementation((_url: string, state: { clientsName?: string; clientsPages?: number }) => {
		historyState.clientsPages = state.clientsPages;
	});
	historyState.clientsPages = undefined;
	for (const key of ['all', 'mine', 'owes', 'noContract', 'doula', 'order', 'needs', 'care', 'due', 'dueFrom', 'dueTo']) {
		pageState.url.searchParams.delete(key);
	}
	historyState.clientsName = undefined;
	searchGate.isHeldOpen = true;
});

interface Caller {
	isContractor?: boolean;
	isDoula?: boolean;
	hasOtherDoulas?: boolean;
	hasDoulaChoice?: boolean;
	hasMine?: boolean;
	hasAnyClient?: boolean | Promise<boolean>;
	doulas?: { value: string; label: string }[];
	everyDoula?: { value: string; label: string }[];
	canChooseDoula?: boolean;
	opensOnMine?: boolean;
	roster?: Promise<{ value: string; label: string }[]>;
	responder?: (path: string, init?: RequestInit) => Promise<Response>;
}

async function setup(
	response?: Response,
	{
		isContractor = false,
		isDoula = false,
		hasOtherDoulas = true,
		hasDoulaChoice = true,
		hasMine = true,
		hasAnyClient = true,
		doulas = [],
		roster,
		everyDoula = doulas,
		canChooseDoula = doulas.length > 0 || roster !== undefined,
		opensOnMine = false,
		responder
	}: Caller = {}
) {
	await testPage.viewport(1440, 900);
	const roles = [...(canChooseDoula ? ['owner'] : []), ...(isDoula ? ['doula'] : [])];
	pageState.data = { session: { ...practiceSession(roles).session, isContractor, hasOtherDoulas, hasMultipleDoulas: hasDoulaChoice } };
	if (responder) apiFetchWithSession.mockImplementation(responder);
	else if (response) apiFetchWithSession.mockResolvedValue(response);
	else apiFetchWithSession.mockImplementation(toApiResponder(fixture));
	await render(Page, {
		data: {
			isContractor,
			isOwner: false,
			isDoula,
			hasOtherDoulas,
			hasDoulaChoice,
			hasMine: Promise.resolve(hasMine),
			hasAnyClient: Promise.resolve(hasAnyClient),
			doulas: roster ?? Promise.resolve(doulas),
			everyDoula: roster ?? Promise.resolve(everyDoula),
			opensOnMine,
			session: { practiceId, staffId: 'staff-1', practiceName: 'Riverside Doula Collective', roles: [], isContractor, timezone: 'America/New_York', onCallChangesAt: '08:00' }
		}
	});
}

const cardLink = (name: string) => testPage.getByRole('link', { name, exact: true });
const pill = (name: string) => testPage.getByRole('checkbox', { name, exact: true });
const search = () => testPage.getByRole('searchbox', { name: 'Find a Client by name' });
const doulaSelect = () => testPage.getByRole('combobox', { name: 'Doula', exact: true });
const loadMore = () => testPage.getByRole('button', { name: 'Load more' });

const doulas = [
	{ value: 'staff-1', label: 'Maya Okonkwo' },
	{ value: 'staff-2', label: 'Priya Raman' }
];

describe('the Clients page as cards', () => {
	it('names the page "Clients" and draws one card for each Client, each a link to the Client\'s page, open on the care under way', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
		for (const client of clients) {
			const care = client.openEngagements?.[0];
			await expect
				.element(cardLink(client.name))
				.toHaveAttribute('href', care ? `/practices/${practiceId}/engagements/${care.engagementId}` : `${base}/${client.clientId}`);
		}
	});

	it('groups the cards under a heading for where care stands, in the order the BFF sent them', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'On call now' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Not yet in care' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Ongoing care' })).toBeVisible();
		const headings = testPage.getByRole('heading', { level: 2 }).elements().map((heading) => heading.textContent);
		expect(headings).toEqual(['On call now', 'Not yet in care', 'Ongoing care']);
	});

	it('keeps one heading where a group runs across a page boundary', async () => {
		const first = { ...clientAt(0), careGroup: 'onCall' as const };
		const second = { ...clientAt(1), careGroup: 'onCall' as const };
		await setup(undefined, {
			responder: (_path, init) =>
				Promise.resolve(jsonResponse(cursorOf(init) === 'next' ? { items: [second], hasMore: false } : { items: [first], nextCursor: 'next', hasMore: true }))
		});
		await loadMore().click();

		await expect.element(cardLink(clientAt(1).name)).toBeVisible();
		expect(testPage.getByRole('heading', { level: 2, name: 'On call now' }).elements()).toHaveLength(1);
	});

	it('says how far along a pregnancy is, the next Visit and the one thing that needs her', async () => {
		await setup();

		const card = testPage.getByRole('link', { name: clientAt(0).name, exact: true });
		await expect.element(card).toHaveAccessibleDescription(/weeks, due Jan 10/);
		await expect.element(card).toHaveAccessibleDescription(/Tomorrow, /);
		await expect.element(testPage.getByText(/overdue$/i)).toBeVisible();
		await expect.element(testPage.getByText('New message', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Request waiting', { exact: true })).toBeVisible();
	});

	it('says late money once, with the days and in the late color, beside a gap in cover (#4523)', async () => {
		const late = { ...clientAt(0), attention: 'gap' as const, owedCents: 170_000, overdueCents: 150_000, owedInvoiceCount: 3, oldestOverdueDays: 34 };
		const notLate = { ...late, clientId: 'client-not-late', name: 'Not Late', owedCents: 150_000, overdueCents: 0, oldestOverdueDays: 0 };
		await setup(jsonResponse({ items: [late, notLate], hasMore: false }));

		await expect.element(cardLink(late.name)).toHaveAccessibleDescription(/\$1,500, 34 days overdue.*Nobody on call/);
		expect(testPage.getByText(/overdue/i).elements()).toHaveLength(1);
		const colorOf = (words: string) => getComputedStyle(testPage.getByText(words, { exact: true }).element()).color;
		await expect.element(testPage.getByText('$1,500 owed', { exact: true })).toBeVisible();
		expect(colorOf('$1,500, 34 days overdue')).not.toBe(colorOf('$1,500 owed'));
	});

	it('names the kind of care for a Client who has a Request and no Engagement', async () => {
		await setup();

		await expect.element(cardLink(clientAt(2).name)).toHaveAccessibleDescription(/Birth and Postpartum request/);
		expect(cardLink(clientAt(1).name).element().hasAttribute('aria-describedby')).toBe(false);
	});

	it('never calls a loss postpartum', async () => {
		const loss = { ...clientAt(3), openEngagements: [defined(defined(clientAt(3).openEngagements)[1])] };
		await setup(jsonResponse({ items: [clientAt(3), { ...loss, clientId: 'client-loss', name: 'Only A Loss' }], hasMore: false }));

		await expect.element(cardLink(clientAt(3).name)).toHaveAccessibleDescription(/weeks postpartum/);
		await expect.element(cardLink('Only A Loss')).toHaveAccessibleDescription(/^Ended Nov 30/);
		await expect.element(cardLink('Only A Loss')).not.toHaveAccessibleDescription(/postpartum/);
	});

	it('draws a card for care that ended, and for an Engagement with no due date', async () => {
		const ended = { ...clientAt(1), careGroup: 'past' as const, hasWork: true };
		const open = { ...clientAt(1), clientId: 'client-9', name: 'Open Ended', openEngagements: [{ engagementId: 'e-9', kind: 'birth', engagementStatus: 'active' }] };
		const loss = { ...clientAt(1), clientId: 'client-8', name: 'Quiet Loss', openEngagements: [{ engagementId: 'e-8', kind: 'birth', engagementStatus: 'active', birthOutcome: 'loss', pregnancyEndedOn: '2026-11-30' }] };
		await setup(jsonResponse({ items: [ended, open, loss], hasMore: false }));

		await expect.element(cardLink(ended.name)).toBeVisible();
		expect(cardLink(ended.name).element().hasAttribute('aria-describedby')).toBe(false);
		expect(cardLink('Open Ended').element().hasAttribute('aria-describedby')).toBe(false);
		await expect.element(cardLink('Quiet Loss')).toHaveAccessibleDescription(/Ended Nov 30/);
	});

	it('says a postpartum Engagement is postpartum, and a birth due past forty weeks only that it is due', async () => {
		const postpartum = { ...clientAt(1), clientId: 'client-7', name: 'Quiet Newborn', openEngagements: [{ engagementId: 'e-7', kind: 'postpartum', engagementStatus: 'active' }] };
		const far = { ...clientAt(1), clientId: 'client-6', name: 'Far Away', openEngagements: [{ engagementId: 'e-6', kind: 'birth', engagementStatus: 'active', dueDate: '2030-01-10' }] };
		await setup(jsonResponse({ items: [postpartum, far], hasMore: false }));

		await expect.element(cardLink('Quiet Newborn')).toHaveAccessibleDescription(/^Postpartum/);
		await expect.element(cardLink('Far Away')).toHaveAccessibleDescription(/^Due Jan 10, 2030/);
	});

	it('names the Doulas on each card where the Practice has several', async () => {
		const withDoulas = {
			...clientAt(1),
			clientId: 'client-5',
			name: 'Two Doulas',
			openEngagements: [
				{ engagementId: 'e-5', kind: 'birth', engagementStatus: 'active', doulaNames: ['Maya Okonkwo', 'Priya Raman'], doulaIds: ['staff-1', 'staff-2'] },
				{ engagementId: 'e-4', kind: 'postpartum', engagementStatus: 'active', doulaNames: ['Maya Okonkwo', 'Solo'], doulaIds: ['staff-1'] }
			]
		};
		await setup(jsonResponse({ items: [withDoulas], hasMore: false }), { hasDoulaChoice: true });

		await expect.element(cardLink('Two Doulas')).toHaveAccessibleDescription(/You.*Priya Raman.*Solo/);
		await expect.element(cardLink('Two Doulas')).not.toHaveAccessibleDescription(/Maya Okonkwo/);
	});

	it('names the reader "You", first among the Doulas, wherever she is listed (#3760)', async () => {
		const withDoulas = {
			...clientAt(1),
			clientId: 'client-5',
			name: 'Two Doulas',
			openEngagements: [{ engagementId: 'e-5', kind: 'birth', engagementStatus: 'active', doulaNames: ['Priya Raman', 'Maya Okonkwo'], doulaIds: ['staff-2', 'staff-1'] }]
		};
		await setup(jsonResponse({ items: [withDoulas], hasMore: false }), { hasDoulaChoice: true });

		await expect.element(cardLink('Two Doulas')).toHaveAccessibleDescription(/You.*Priya Raman/);
		await expect.element(testPage.getByText('You', { exact: true }).last()).toBeVisible();
	});

	it('names no Doula on a card where the Practice has one', async () => {
		const held = { ...clientAt(1), clientId: 'client-5', name: 'One Doula', openEngagements: [{ engagementId: 'e-5', kind: 'birth', engagementStatus: 'active', doulaNames: ['Maya Okonkwo'], doulaIds: ['staff-1'] }] };
		await setup(jsonResponse({ items: [held], hasMore: false }), { isDoula: true, hasDoulaChoice: false, doulas: doulas.slice(0, 1) });

		await expect.element(cardLink('One Doula')).toBeVisible();
		await expect.element(cardLink('One Doula')).not.toHaveAccessibleDescription(/Maya/);
	});

	it('names a Doula who left when the Practice has one Doula now', async () => {
		const held = { ...clientAt(1), clientId: 'client-5', name: 'Left Behind', openEngagements: [{ engagementId: 'e-5', kind: 'birth', engagementStatus: 'active', doulaNames: ['Gone Away'], doulaIds: ['staff-gone'] }] };
		await setup(jsonResponse({ items: [held], hasMore: false }), { isDoula: true, hasDoulaChoice: false, doulas: doulas.slice(0, 1) });

		await expect.element(cardLink('Left Behind')).toHaveAccessibleDescription(/Gone Away/);
	});

	it('waits for the roster before it decides whether to name the Doulas of a Practice of one', async () => {
		const roster = Promise.withResolvers<{ value: string; label: string }[]>();
		const held = { ...clientAt(1), clientId: 'client-5', name: 'Left Behind', openEngagements: [{ engagementId: 'e-5', kind: 'birth', engagementStatus: 'active', doulaNames: ['Gone Away'], doulaIds: ['staff-gone'] }] };
		await setup(jsonResponse({ items: [held], hasMore: false }), { hasDoulaChoice: false, roster: roster.promise });
		await expect.element(cardLink('Left Behind')).not.toHaveAccessibleDescription(/Gone Away/);

		roster.resolve(doulas.slice(0, 1));

		await expect.element(cardLink('Left Behind')).toHaveAccessibleDescription(/Gone Away/);
	});
});

describe('the header', () => {
	it('sends "Add a Client" to the add form, whatever the Practice holds', async () => {
		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Add a Client' })).toHaveAttribute('href', `${base}/new?from=clients`);
	});

	it('opens the add form where the Practice holds no Client record', async () => {
		await setup(jsonResponse({ items: [], hasMore: false }), { hasAnyClient: false });

		await expect.element(testPage.getByRole('link', { name: 'Add a Client' })).toHaveAttribute('href', `${base}/new?from=clients`);
	});

	it('draws the link before the Practice\'s Clients have been counted', async () => {
		await setup(jsonResponse({ items: [], hasMore: false }), { hasAnyClient: new Promise<boolean>(() => {}) });

		await expect.element(testPage.getByRole('link', { name: 'Add a Client' })).toHaveAttribute('href', `${base}/new?from=clients`);
		await expect.element(testPage.getByRole('status', { name: 'Loading Clients' })).toBeVisible();
	});

	it('draws the cards before the Clients have been counted (#3757)', async () => {
		await setup(undefined, { isContractor: true, hasAnyClient: new Promise<boolean>(() => {}) });

		await expect.element(cardLink(clientAt(1).name)).toBeVisible();
	});

	it('draws no "Add a Client" for a contractor Doula', async () => {
		await setup(undefined, { isContractor: true });

		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add a Client' })).not.toBeInTheDocument();
		await expect.element(toggle('Owes money', false)).not.toBeInTheDocument();
	});
});

describe('the pills', () => {
	it('are all off by default', async () => {
		await setup();

		await expect.element(pill('Needs you')).not.toBeChecked();
		await expect.element(pill('Past')).not.toBeChecked();
		expect(requestUrls()[0]).toBe(`/api${base}`);
	});

	it('ask the BFF for what needs her', async () => {
		pageState.url.searchParams.set('needs', 'true');
		await setup();

		await expect.element(pill('Needs you')).toBeChecked();
		await vi.waitFor(() => expect(requestUrls()[0]).toBe(`/api${base}?needs=true`));
	});

	it('ask the BFF for care that ended', async () => {
		pageState.url.searchParams.set('care', 'past');
		await setup();

		await expect.element(pill('Past')).toBeChecked();
		await vi.waitFor(() => expect(requestUrls()[0]).toBe(`/api${base}?care=past`));
	});

	it('are links with no script, and with one go to their address keeping the typed name', async () => {
		historyState.clientsName = 'Zelda';
		pageState.url.searchParams.set('doula', 'staff-2');
		await setup(undefined, { doulas });

		await expect.element(pill('Needs you')).toHaveAttribute('href', `${base}?needs=true&doula=staff-2`);
		await pill('Needs you').click();

		expect(goto).toHaveBeenCalledWith(`${base}?needs=true&doula=staff-2`, { state: { clientsName: 'Zelda' } });
	});

	// #2737: a name typed and not yet searched goes with whatever is pressed next.
	it.each([
		['Needs you', () => pill('Needs you').click()],
		['No care yet', () => pill('No care yet').click()],
		['Past', () => pill('Past').click()],
		['Owes money', () => toggle('Owes money', false).click()],
		['No Contract', () => toggle('No Contract', false).click()],
		['a Doula', () => pill('Priya Raman').click()],
		['a due month', () => dueSelect().selectOptions('2027-03')]
	])('narrow by a name only typed so far when %s is picked, and keep it out of the address', async (_pick, choose) => {
		await setup(undefined, { doulas });
		await search().fill('Camille');

		await choose();

		expect(goto).toHaveBeenCalledOnce();
		const [href, options] = goto.mock.calls[0] as [string, unknown];
		expect(options).toMatchObject({ state: { clientsName: 'Camille' } });
		expect(href).not.toContain('Camille');
		await expect.element(search()).toHaveValue('Camille');
	});

	it('keep what narrows the list when one is pressed', async () => {
		pageState.url.searchParams.set('owes', 'true');
		pageState.url.searchParams.set('noContract', 'true');
		pageState.url.searchParams.set('mine', 'true');
		pageState.url.searchParams.set('all', 'true');
		pageState.url.searchParams.set('due', '2027-03');
		await setup(undefined, { isDoula: true });

		await expect.element(pill('Needs you')).toHaveAttribute('href', `${base}?needs=true&mine=true&owes=true&noContract=true&due=2027-03&all=true`);
	});

	it('ask for past care and no care yet together, and drop one alone', async () => {
		pageState.url.searchParams.set('care', 'past,nowork');
		await setup();

		await expect.element(pill('Past')).toBeChecked();
		await expect.element(pill('No care yet')).toBeChecked();
		await expect.element(pill('Past')).toHaveAttribute('href', `${base}?care=nowork`);
		await expect.element(pill('No care yet')).toHaveAttribute('href', `${base}?care=past`);
		await vi.waitFor(() => expect(requestUrls()[0]).toBe(`/api${base}?care=past%2Cnowork`));
	});

	it('ask for past care that needs her too, one box on top of the other', async () => {
		pageState.url.searchParams.set('needs', 'true');
		await setup();

		await expect.element(pill('Past')).toHaveAttribute('href', `${base}?needs=true&care=past`);
		await expect.element(pill('Needs you')).toHaveAttribute('href', base);
	});
});

describe('the Doula pill', () => {
	it('is drawn where the Practice has more than one Doula and she may choose', async () => {
		await setup(undefined, { doulas });

		await expect.element(pill('Priya Raman')).toBeVisible();
	});

	it('is not drawn for a Practice of one, or for a caller who cannot choose', async () => {
		await setup(undefined, { doulas: doulas.slice(0, 1), hasDoulaChoice: false });

		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		await expect.element(pill('Maya Okonkwo')).not.toBeInTheDocument();
	});

	it('stays while a Doula is applied, so it can be cleared', async () => {
		pageState.url.searchParams.set('doula', 'staff-gone');
		await setup(undefined, { doulas: doulas.slice(0, 1), hasDoulaChoice: false });

		await expect.element(pill('Another Doula')).toBeChecked();
	});

	it('narrows to one Doula as soon as she is chosen, keeping the pill and the typed name', async () => {
		pageState.url.searchParams.set('needs', 'true');
		await setup(undefined, { doulas });
		await search().fill('Zelda');

		await pill('Priya Raman').click();

		await vi.waitFor(() =>
			expect(goto).toHaveBeenCalledWith(`${base}?needs=true&doula=staff-2`, { state: { clientsName: 'Zelda' }, replaceState: false, reset: false })
		);
	});

	it('names the Doula from the whole roster when she holds no Client', async () => {
		pageState.url.searchParams.set('doula', 'staff-3');
		await setup(undefined, { doulas, everyDoula: [...doulas, { value: 'staff-3', label: 'Joss Adeyemi' }] });

		await expect.element(pill('Joss Adeyemi')).toBeChecked();
	});

	it('does not claim a name before the roster has landed', async () => {
		const roster = Promise.withResolvers<{ value: string; label: string }[]>();
		pageState.url.searchParams.set('doula', 'staff-2');
		await setup(undefined, { roster: roster.promise });
		await expect.element(doulaSelect()).toBeDisabled();

		roster.resolve(doulas);

		await expect.element(pill('Priya Raman')).toBeChecked();
	});

	it('says so when the address names a Doula the Practice does not hold', async () => {
		pageState.url.searchParams.set('doula', 'not-a-doula');
		await setup(jsonResponse('no', 400), { doulas });

		await expect.element(testPage.getByText("That Doula isn't in this Practice")).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show current Clients' })).toHaveAttribute('href', base);
	});
});

describe('the Name field', () => {
	it('searches by the typed name, keeping it out of every address', async () => {
		await setup();
		await search().fill('Zelda Fitzgerald');

		await userEvent.keyboard('{Enter}');

		expect(goto).toHaveBeenCalledWith(base, { state: { clientsName: 'Zelda Fitzgerald' } });
		const addresses = [...goto.mock.calls.map((call) => String(call[0])), ...requestUrls()];
		for (const address of addresses) expect(decodeURIComponent(address)).not.toContain('Zelda');
	});

	it('labels the search field on screen, as the box\'s own label, not an aria-label (#3751)', async () => {
		await setup();

		await expect.element(testPage.getByText('Find a Client by name', { exact: true })).toBeVisible();
		await expect.element(testPage.getByLabelText('Find a Client by name')).toBeVisible();
		await expect.element(search()).not.toHaveAttribute('aria-label');
	});

	it('searches by the typed name when the Search button is pressed (#3751)', async () => {
		await setup();
		await search().fill('Zelda Fitzgerald');

		await testPage.getByRole('button', { name: 'Search', exact: true }).click();

		expect(goto).toHaveBeenCalledWith(base, { state: { clientsName: 'Zelda Fitzgerald' } });
	});

	it('draws "Your fee" on a card whose list line carries one (#3760)', async () => {
		await setup();

		await expect.element(testPage.getByText('Your fee').first()).toBeVisible();
		await expect.element(testPage.getByText('$1,200.00').first()).toBeVisible();
	});

	it('asks a phone keyboard for a Search key and does not search as she types (#3751)', async () => {
		await setup();
		await expect.element(search()).toHaveAttribute('enterkeyhint', 'search');
		await search().fill('Zelda');

		expect(goto).not.toHaveBeenCalled();
	});

	it('asks the BFF for the name in the body, not the address', async () => {
		historyState.clientsName = 'Zelda';
		await setup();

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalled());
		expect(requestUrls()[0]).toBe(`/api${base}/list`);
		expect(JSON.parse(bodyText(apiFetchWithSession.mock.calls[0]?.[1] as RequestInit))).toMatchObject({ name: 'Zelda' });
	});

	it('is drawn only past ten Clients, or with a next page, or while a name is applied', async () => {
		searchGate.isHeldOpen = false;
		await setup();

		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		await expect.element(search()).not.toBeInTheDocument();
	});

	it('keeps a name typed before the page took over', async () => {
		apiFetchWithSession.mockImplementation(toApiResponder(fixture));
		await testPage.viewport(1440, 900);
		const target = document.createElement('div');
		document.body.append(target);
		const app = mount(Page, {
			target,
			props: {
				data: {
					isContractor: false,
					isOwner: false,
					isDoula: false,
					hasOtherDoulas: true,
					hasDoulaChoice: true,
					hasMine: Promise.resolve(true),
					hasAnyClient: Promise.resolve(true),
					doulas: Promise.resolve([]),
					everyDoula: Promise.resolve([]),
					opensOnMine: false,
					session: { practiceId, staffId: 'staff-1', practiceName: 'Riverside Doula Collective', roles: [], isContractor: false, timezone: 'America/New_York', onCallChangesAt: '08:00' }
				}
			}
		});
		(search().element() as HTMLInputElement).value = 'Early';
		flushSync();

		await expect.element(search()).toHaveValue('Early');
		(search().element() as HTMLInputElement).focus();
		await userEvent.keyboard('{Enter}');

		expect(goto).toHaveBeenCalledWith(base, { state: { clientsName: 'Early' } });
		await unmount(app);
		target.remove();
	});
});

const toggle = (name: string, isPressed: boolean) => testPage.getByRole('checkbox', { name, checked: isPressed });

// Every control the row draws, as a box: what a filter turning on or off must not move.
// `querySelectorAll` is the document-level case of `.claude/rules/svelte-tests.md`: the row's controls
// are many roles at once (links, buttons, selects, a summary) and the fact is about all their boxes.
function rowBoxes(): number[][] {
	return [...document.querySelectorAll('form a, form button, form select, form summary, form input[type="search"]')]
		.filter((control) => control.getClientRects().length > 0)
		.map((control) => {
			const box = control.getBoundingClientRect();
			return [box.x, box.y, box.width, box.height].map((value) => Math.round(value * 100) / 100);
		});
}

describe('the narrowing filters', () => {
	it('are in the row at a wide width, with no Apply and no form checkbox', async () => {
		await setup(undefined, { doulas });

		await expect.element(toggle('Owes money', false)).toBeVisible();
		await expect.element(toggle('No Contract', false)).toBeVisible();
		await expect.element(pill('Priya Raman')).toBeVisible();
		await expect.element(testPage.getByRole('combobox', { name: 'Due' })).toHaveDisplayValue('Due any time');
		expect(document.querySelector('form input[type="checkbox"]')).toBeNull();
		await expect.element(testPage.getByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
		await expect.element(testPage.getByText(/^Filters/)).not.toBeVisible();
	});

	it('say they are on as checked boxes, and apply at once', async () => {
		pageState.url.searchParams.set('noContract', 'true');
		await setup();

		await expect.element(toggle('No Contract', true)).toBeVisible();
		await toggle('Owes money', false).click();
		expect(goto).toHaveBeenCalledWith(`${base}?owes=true&noContract=true`, noName);
		await toggle('No Contract', true).click();
		expect(goto).toHaveBeenLastCalledWith(base, noName);
	});

	it.each([1660, 1440, 390, 320])('leave every box in the row where it was when filters are turned on, at %ipx', async (width) => {
		await setup(undefined, { isDoula: true, doulas });
		await testPage.viewport(width, 900);
		if (width < 640) await testPage.getByText(/^Filters/).click();
		await expect.element(toggle('Owes money', false)).toBeVisible();
		const off = rowBoxes();

		pageState.url.searchParams.set('owes', 'true');
		pageState.url.searchParams.set('noContract', 'true');
		await expect.element(toggle('Owes money', true)).toBeVisible();

		expect(rowBoxes()).toEqual(off);
	});

	it('fold behind "Filters", which counts the ones that are on, below 43rem', async () => {
		pageState.url.searchParams.set('owes', 'true');
		pageState.url.searchParams.set('due', '2027-03');
		await setup();
		await testPage.viewport(390, 900);

		await expect.element(testPage.getByText('Filters (2)')).toBeVisible();
		await expect.element(toggle('Owes money', true)).toBeVisible();
	});

	it('are closed behind "Filters" below 43rem while none is on', async () => {
		await setup();
		await testPage.viewport(390, 900);

		await expect.element(testPage.getByText('Filters', { exact: true })).toBeVisible();
		const fold = testPage.getByText('Filters', { exact: true }).element().closest('details')!;
		expect(fold.open).toBe(false);
		await testPage.getByText('Filters', { exact: true }).click();
		expect(fold.open).toBe(true);
		await expect.element(toggle('Owes money', false)).toBeVisible();
	});

	it('offers "You" in the Doula filter only to a Doula who holds a live Client', async () => {
		await setup(undefined, { isDoula: true, hasMine: false });

		await expect.element(toggle('Owes money', false)).toBeVisible();
		await expect.element(pill('You')).not.toBeInTheDocument();
	});

	it('offers a Doula "You", and narrows to her own through the old address', async () => {
		await setup(undefined, { isDoula: true });
		await testPage.viewport(1440, 900);

		await pill('You').click();

		expect(goto).toHaveBeenCalledWith(`${base}?mine=true`, { state: { clientsName: '' }, replaceState: false, reset: false });
	});

	it('shows "You" on where the address says mine=true, and switches it off', async () => {
		pageState.url.searchParams.set('mine', 'true');
		await setup(undefined, { isDoula: true });
		await testPage.viewport(1440, 900);

		await expect.element(pill('You')).toBeChecked();
		await pill('You').click();
		expect(goto).toHaveBeenCalledWith(base, { state: { clientsName: '' }, replaceState: false, reset: false });
	});

	it('offer no money filter to a contractor Doula, and no narrowing at all', async () => {
		await setup(undefined, { isContractor: true });

		await expect.element(pill('Needs you')).toBeVisible();
		await expect.element(toggle('Owes money', false)).not.toBeInTheDocument();
		await expect.element(toggle('No Contract', false)).not.toBeInTheDocument();
		await expect.element(pill('No care yet')).not.toBeInTheDocument();
		await expect.element(pill('Past')).not.toBeInTheDocument();
	});

	it('draw only what could match in the chosen list', async () => {
		pageState.url.searchParams.set('care', 'nowork');
		await setup(undefined, { doulas });

		await expect.element(pill('No care yet')).toBeChecked();
		await expect.element(toggle('Owes money', false)).not.toBeInTheDocument();
		await expect.element(toggle('No Contract', false)).not.toBeInTheDocument();
		await expect.element(pill('Priya Raman')).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('combobox', { name: 'Due' })).not.toBeInTheDocument();
	});

	it('draw Owes money under Past, and nothing for open care', async () => {
		pageState.url.searchParams.set('care', 'past');
		await setup(undefined, { doulas });

		await expect.element(toggle('Owes money', false)).toBeVisible();
		await expect.element(toggle('No Contract', false)).not.toBeInTheDocument();
		await expect.element(pill('Priya Raman')).not.toBeInTheDocument();
	});

	it('draw a filter that is on even where it could match nothing', async () => {
		pageState.url.searchParams.set('care', 'past');
		pageState.url.searchParams.set('noContract', 'true');
		await setup();

		await expect.element(toggle('No Contract', true)).toBeVisible();
	});

	it('are dropped from the address of a list that could never match them', async () => {
		pageState.url.searchParams.set('owes', 'true');
		pageState.url.searchParams.set('noContract', 'true');
		pageState.url.searchParams.set('due', '2027-03');
		await setup(undefined, { isDoula: true });

		await expect.element(pill('Past')).toHaveAttribute('href', `${base}?care=past&owes=true`);
		await expect.element(pill('No care yet')).toHaveAttribute('href', `${base}?care=nowork`);
	});

	it('ask the BFF for Clients with no care yet', async () => {
		pageState.url.searchParams.set('care', 'nowork');
		await setup();

		await vi.waitFor(() => expect(requestUrls()[0]).toBe(`/api${base}?care=nowork`));
	});

	it('apply a due month at once', async () => {
		await setup();
		await testPage.getByRole('combobox', { name: 'Due' }).selectOptions('2027-03');

		expect(goto).toHaveBeenCalledWith(`${base}?due=2027-03`, { ...noName, replaceState: false, reset: false });
	});

	it('names a due month the address holds beyond the ones offered', async () => {
		pageState.url.searchParams.set('due', '2031-08');
		await setup();

		await expect.element(testPage.getByRole('combobox', { name: 'Due' })).toHaveDisplayValue('Due August 2031');
	});

	it('opens From and To for "Due on chosen days", and applies them', async () => {
		await setup();
		await testPage.getByRole('combobox', { name: 'Due' }).selectOptions('choose');
		await testPage.getByLabelText('From').fill('2027-03-01');
		await testPage.getByLabelText('To').fill('2027-03-15');
		await testPage.getByRole('button', { name: 'Apply' }).click();

		expect(goto).toHaveBeenCalledWith(`${base}?dueFrom=2027-03-01&dueTo=2027-03-15`, noName);
	});

	it('keeps the days when "Due on chosen days" is chosen again, and the range already in the address', async () => {
		pageState.url.searchParams.set('dueFrom', '2027-03-01');
		pageState.url.searchParams.set('dueTo', '2027-03-15');
		await setup();

		await expect.element(testPage.getByLabelText('From')).toHaveValue('2027-03-01');
		await testPage.getByRole('combobox', { name: 'Due' }).selectOptions('choose');
		await expect.element(testPage.getByLabelText('To')).toHaveValue('2027-03-15');
	});

	it('refuses a range that runs backward and puts focus on the day to fix', async () => {
		await setup();
		await testPage.getByRole('combobox', { name: 'Due' }).selectOptions('choose');
		await testPage.getByLabelText('From').fill('2027-03-15');
		await testPage.getByLabelText('To').fill('2027-03-01');
		await testPage.getByRole('button', { name: 'Apply' }).click();

		expect(goto).not.toHaveBeenCalled();
		await expect.element(testPage.getByLabelText('To')).toHaveFocus();
	});

	it('refuses a range with no start, and focuses its From', async () => {
		await setup();
		await testPage.getByRole('combobox', { name: 'Due' }).selectOptions('choose');
		await testPage.getByLabelText('From').fill('');
		await testPage.getByRole('button', { name: 'Apply' }).click();

		expect(goto).not.toHaveBeenCalled();
		await expect.element(testPage.getByLabelText('From')).toHaveFocus();
	});

	it('clears every filter but the pill from "Clear filters", under the days', async () => {
		pageState.url.searchParams.set('needs', 'true');
		pageState.url.searchParams.set('owes', 'true');
		await setup();
		await testPage.getByRole('combobox', { name: 'Due' }).selectOptions('choose');

		await testPage.getByRole('link', { name: 'Clear filters' }).click();

		expect(goto).toHaveBeenCalledWith(`${base}?needs=true`, { state: { clientsName: '' } });
	});
});

const dueSelect = () => testPage.getByRole('combobox', { name: 'Due' });
const nameDays = (from: string, to: string) => {
	if (from) pageState.url.searchParams.set('dueFrom', from);
	if (to) pageState.url.searchParams.set('dueTo', to);
};

describe('an address whose due days are not a range (#3923)', () => {
	it.each([
		{ kind: 'To before From', from: '2027-03-31', to: '2027-03-01', message: TO_BEFORE_FROM, atFault: 'To', shown: ['2027-03-31', '2027-03-01'] },
		{ kind: 'From alone', from: '2027-03-31', to: '', message: ENTER_TO_DAY, atFault: 'To', shown: ['2027-03-31', ''] },
		{ kind: 'To alone', from: '', to: '2027-03-01', message: ENTER_FROM_DAY, atFault: 'From', shown: ['', '2027-03-01'] },
		{ kind: 'a day that is not a day', from: '2027-02-31', to: '2027-03-01', message: ENTER_FROM_DAY, atFault: 'From', shown: ['', '2027-03-01'] }
	])('opens on the days with the message at the box at fault: $kind', async ({ from, to, message, atFault, shown }) => {
		nameDays(from, to);
		await setup();
		navigation.onMove!({});

		await expect.element(dueSelect()).toHaveDisplayValue('Due on chosen days');
		await expect.element(testPage.getByLabelText('From')).toHaveValue(shown[0]);
		await expect.element(testPage.getByLabelText('To')).toHaveValue(shown[1]);
		await expect.element(testPage.getByRole('alert')).toHaveTextContent(message);
		await expect.element(testPage.getByLabelText(atFault)).toHaveAccessibleDescription(`Both days are included. ${message}`);
		await expect.element(testPage.getByLabelText(atFault)).toHaveFocus();
	});

	it('asks for no Clients and shows none', async () => {
		nameDays('2027-03-31', '2027-03-01');
		await setup();

		await expect.element(testPage.getByRole('alert')).toBeVisible();
		expect(requestUrls()).toEqual([]);
		await expect.element(cardLink(clientAt(0).name)).not.toBeInTheDocument();
		await expect.element(testPage.getByText(/^\d+ Clients?$/)).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('status', { name: 'Loading Clients' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'Clear filters' })).toBeVisible();
	});

	it('takes away the Clients of the view before it, and brings the list back once the days are a range', async () => {
		await setup();
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();

		nameDays('2027-03-31', '2027-03-01');
		navigation.onMove!({});
		await expect.element(testPage.getByRole('alert')).toHaveTextContent(TO_BEFORE_FROM);
		await expect.element(cardLink(clientAt(0).name)).not.toBeInTheDocument();

		pageState.url.searchParams.set('dueTo', '2027-04-30');
		navigation.onMove!({});
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		await expect.element(testPage.getByRole('alert')).not.toBeInTheDocument();
		expect(requestUrls().at(-1)).toContain('dueFrom=2027-03-31&dueTo=2027-04-30');
	});

	it('leaves out the answer to a read the refused days overtook', async () => {
		const slow = Promise.withResolvers<Response>();
		await setup(undefined, { responder: () => slow.promise });
		nameDays('2027-03-31', '2027-03-01');
		navigation.onMove!({});
		await expect.element(testPage.getByRole('alert')).toBeVisible();

		slow.resolve(jsonResponse({ items: [clientAt(0)], hasMore: false }));
		await slow.promise;
		await expect.element(cardLink(clientAt(0).name)).not.toBeInTheDocument();
	});

	it('keeps the days on the way to another list, and leaves them with "Due any time"', async () => {
		nameDays('2027-03-31', '2027-03-01');
		await setup();

		await expect.element(pill('Needs you')).toHaveAttribute('href', `${base}?needs=true&dueFrom=2027-03-31&dueTo=2027-03-01`);
		await dueSelect().selectOptions('');
		expect(goto).toHaveBeenCalledWith(base, { ...noName, replaceState: false, reset: false });
	});

	it('means nothing to a contractor Doula, who has no Due filter', async () => {
		nameDays('2027-03-31', '2027-03-01');
		await setup(undefined, { isContractor: true });

		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		await expect.element(testPage.getByRole('alert')).not.toBeInTheDocument();
	});
});

describe('the count line', () => {
	it('says how many Clients the list holds, as a line you can see', async () => {
		await setup(undefined, { doulas });

		await expect.element(testPage.getByRole('status').filter({ hasText: /^\d+ Clients?$/ })).toBeVisible();
	});
});

describe('an empty page', () => {
	const none = jsonResponse({ items: [], hasMore: false });

	it('says nobody is in care yet and offers the Clients with no care yet', async () => {
		await setup(none);

		await expect.element(testPage.getByText('No Client is in care')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show Clients with no care yet' })).toHaveAttribute('href', `${base}?care=nowork`);
	});

	it('says there are no Clients at a Practice that holds none', async () => {
		await setup(none, { hasAnyClient: false });

		await expect.element(testPage.getByText('No Clients yet')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show Clients with no care yet' })).not.toBeInTheDocument();
	});

	it('says nothing needs her', async () => {
		pageState.url.searchParams.set('needs', 'true');
		await setup(none);

		await expect.element(testPage.getByText('Nothing needs you')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show current Clients' })).toHaveAttribute('href', base);
	});

	it('says there are no past Clients', async () => {
		pageState.url.searchParams.set('care', 'past');
		await setup(none);

		await expect.element(testPage.getByText('No past Clients')).toBeVisible();
	});

	it('says no Clients match a narrowing, and offers the whole list', async () => {
		pageState.url.searchParams.set('owes', 'true');
		await setup(none);

		await expect.element(testPage.getByText('No Clients match')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show current Clients' })).toHaveAttribute('href', base);
	});

	it('offers nothing further from "Mine" where the list opens on it', async () => {
		pageState.url.searchParams.set('mine', 'true');
		await setup(none, { isDoula: true, opensOnMine: true });

		await expect.element(testPage.getByText('No Clients match')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /Show/ })).not.toBeInTheDocument();
	});

	it('offers to search every Client for a name that found nobody here and somebody elsewhere', async () => {
		historyState.clientsName = 'Nobody';
		await setup(undefined, { responder: matching(0, 2) });

		await expect.element(testPage.getByText('No Client named "Nobody" in this list')).toBeVisible();
		await testPage.getByRole('button', { name: 'Search every Client' }).click();

		expect(goto).toHaveBeenCalledWith(`${base}?all=true`, { state: { clientsName: 'Nobody' } });
	});

	it('offers to add the Client when no list holds the name', async () => {
		historyState.clientsName = 'Nobody';
		await setup(undefined, { responder: matching(0, 0) });

		await expect.element(testPage.getByText('No Client named "Nobody"', { exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add a Client' }).last()).toHaveAttribute('href', `${base}/new?from=clients`);
	});

	it('says how many more Clients a name matches than the list shows, as a link to them (#4504)', async () => {
		historyState.clientsName = 'Hargrove';
		await setup(undefined, { responder: matching(1, 23) });

		const more = testPage.getByRole('link', { name: 'Show 22 more named "Hargrove"' });
		await expect.element(more).toHaveAttribute('href', `${base}?all=true`);
		await more.click();

		expect(goto).toHaveBeenCalledWith(`${base}?all=true`, { state: { clientsName: 'Hargrove' } });
	});

	it('offers to add the Client when even every Client holds no such name', async () => {
		pageState.url.searchParams.set('all', 'true');
		historyState.clientsName = 'Nobody';
		await setup(none);

		await expect.element(testPage.getByRole('link', { name: 'Add a Client' }).last()).toHaveAttribute('href', `${base}/new?from=clients`);
	});

	it.each([
		{ filter: 'Past', key: 'care', value: 'past', message: 'No past Clients' },
		{ filter: 'Needs you', key: 'needs', value: 'true', message: 'Nothing needs you' },
		{ filter: 'No care yet', key: 'care', value: 'nowork', message: 'Every Client has care' }
	])('says what an empty $filter is empty of to a contractor Doula who has Clients (#3757)', async ({ key, value, message }) => {
		pageState.url.searchParams.set(key, value);
		await setup(none, { isContractor: true });

		await expect.element(testPage.getByText(message)).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show current Clients' })).toHaveAttribute('href', base);
		await expect.element(testPage.getByText(/Work reaches you as an Offer/)).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'How to add Clients of your own' })).not.toBeInTheDocument();
	});

	it('sends a contractor Doula with no Client in care to no Past list, which holds nobody', async () => {
		await setup(none, { isContractor: true });

		await expect.element(testPage.getByText('No Client is in care')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show past Clients' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'How to add Clients of your own' })).toHaveAttribute('href', `${base}/new?from=clients`);
	});

	it('offers a contractor Doula no "Add a Client" when no Client holds the name (#3757)', async () => {
		pageState.url.searchParams.set('all', 'true');
		historyState.clientsName = 'Nobody';
		await setup(none, { isContractor: true });

		await expect.element(testPage.getByText('No Client named "Nobody"')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show current Clients' })).toHaveAttribute('href', base);
		await expect.element(testPage.getByRole('link', { name: 'Add a Client' })).not.toBeInTheDocument();
	});

	it('says work reaches a contractor Doula with no Clients at all as an Offer', async () => {
		await setup(none, { isContractor: true, hasAnyClient: false });

		await expect.element(testPage.getByText('Work reaches you as an Offer, so there are no Clients here yet.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'How to add Clients of your own' })).toHaveAttribute('href', `${base}/new?from=clients`);
	});
});

/**
 * A name that `here` Clients in the list match, and `everywhere` of every Client.
 */
function matching(here: number, everywhere: number) {
	return (path: string, init?: RequestInit) => {
		if (!path.endsWith('/list')) return Promise.resolve(jsonResponse({}));
		const count = (JSON.parse(init!.body as string) as { all: boolean }).all ? everywhere : here;
		return Promise.resolve(jsonResponse({ items: count === 0 ? [] : [clientAt(0)], hasMore: false, clientCount: count }));
	};
}

describe('a read that fails', () => {
	it('says in plain words that the Clients did not load, and keeps the server\'s text off the screen', async () => {
		await setup(textResponse('Server rejected the Clients list request'));

		await expect.element(testPage.getByText("Your Clients didn't load.", { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Server rejected the Clients list request')).not.toBeInTheDocument();
	});

	it('loads the list again, and the roster behind the Doula pill, from "Try again"', async () => {
		await setup(textResponse('no'));
		await expect.element(testPage.getByText(/Your Clients didn't load/)).toBeVisible();
		invalidate.mockClear();

		apiFetchWithSession.mockImplementation(toApiResponder(fixture));
		await testPage.getByRole('button', { name: 'Try again' }).click();

		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		expect(invalidate).toHaveBeenCalledWith('app:clients');
	});
});

// #3603: a return to Clients draws the cards it held at once, and reads again behind them.
describe('Clients opened again', () => {
	it('draws the cards it last read in its first frame, while it reads again', async () => {
		await setup();
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		cleanup();

		await setup(undefined, { responder: () => new Promise(() => {}) });

		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		expect(testPage.getByRole('status', { name: 'Loading Clients' }).elements()).toHaveLength(0);
	});

	it('keeps the cards when the read behind them fails', async () => {
		await setup();
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		cleanup();

		await setup(jsonResponse({ title: 'Unavailable' }, 503));

		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		expect(testPage.getByText("Your Clients didn't load.").elements()).toHaveLength(0);
	});

	it('drops the cards when the read behind them is refused', async () => {
		await setup();
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		cleanup();

		await setup(jsonResponse({ title: 'Forbidden' }, 403));

		await expect.element(cardLink(clientAt(0).name)).not.toBeInTheDocument();
	});
});

describe('Load more', () => {
	const pages = [
		{ items: [clientAt(0)], nextCursor: 'cursor-2', hasMore: true },
		{ items: [clientAt(1)], nextCursor: 'cursor-3', hasMore: true },
		{ items: [clientAt(2)], hasMore: false }
	];
	const answerPages = (_path: string, init?: RequestInit) => {
		const index = Math.max(0, ['', 'cursor-2', 'cursor-3'].indexOf(cursorOf(init)));
		return Promise.resolve(jsonResponse(pages[index]));
	};

	it('adds the next page under the cards already there, and keeps how many are open in the history entry', async () => {
		await setup(undefined, { responder: answerPages });
		await loadMore().click();

		await expect.element(cardLink(clientAt(1).name)).toBeVisible();
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		expect(replaceState).toHaveBeenLastCalledWith('', { clientsName: undefined, clientsPages: 2 });
	});

	it('stamps nothing when the page lands after she has left for a Client', async () => {
		await setup(undefined, { responder: answerPages });
		await expect.element(loadMore()).toBeVisible();
		replaceState.mockClear();

		navigation.onBefore({ to: { url: new URL(`https://example.test${base}/${clientAt(1).clientId}`) } });
		await loadMore().click();
		await expect.element(cardLink(clientAt(1).name)).toBeVisible();

		expect(replaceState).not.toHaveBeenCalled();
	});

	// #3603: the rows a person opened are what a return draws.
	it('holds the pages she opened, so a return draws them all at once', async () => {
		await setup(undefined, { responder: answerPages });
		await loadMore().click();
		await expect.element(cardLink(clientAt(1).name)).toBeVisible();
		cleanup();

		await setup(undefined, { responder: () => new Promise(() => {}) });

		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		await expect.element(cardLink(clientAt(1).name)).toBeVisible();
	});

	it('says a later page did not load, and leaves the cards already on screen', async () => {
		await setup(undefined, { responder: (_path, init) => Promise.resolve(cursorOf(init) ? textResponse('the practice is gone') : jsonResponse(pages[0])) });
		await loadMore().click();

		await expect.element(testPage.getByText("More Clients didn't load. Try again.")).toBeVisible();
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		await expect.element(testPage.getByText('the practice is gone')).not.toBeInTheDocument();
	});

	it('is not drawn while a newer filter\'s first page is on its way', async () => {
		await setup(undefined, { responder: answerPages });
		await expect.element(loadMore()).toBeVisible();
		const slow = Promise.withResolvers<Response>();
		apiFetchWithSession.mockReturnValueOnce(slow.promise);

		pageState.url.searchParams.set('needs', 'true');

		await expect.element(loadMore()).not.toBeInTheDocument();
		slow.resolve(jsonResponse(pages[2]));
		await expect.element(cardLink(clientAt(2).name)).toBeVisible();
		await expect.element(loadMore()).not.toBeInTheDocument();
	});

	it('is not drawn while Apply has been pressed and the address has not yet changed', async () => {
		await setup(undefined, { responder: answerPages });
		await expect.element(loadMore()).toBeVisible();
		goto.mockReturnValueOnce(new Promise(() => {}));

		await pill('Needs you').click();

		await expect.element(loadMore()).not.toBeInTheDocument();
	});

	it('drops a page that lands after the filter moved', async () => {
		await setup(undefined, { responder: answerPages });
		await expect.element(loadMore()).toBeVisible();
		const late = Promise.withResolvers<Response>();
		apiFetchWithSession.mockReturnValueOnce(late.promise);
		await loadMore().click();

		await pill('Past').click();
		late.resolve(jsonResponse({ items: [{ ...clientAt(3), name: 'Stale Filter Client' }], hasMore: false }));

		await expect.element(cardLink('Stale Filter Client')).not.toBeInTheDocument();
	});

	it('swallows a failure of a page whose filter has since moved', async () => {
		await setup(undefined, { responder: answerPages });
		await expect.element(loadMore()).toBeVisible();
		const late = Promise.withResolvers<Response>();
		apiFetchWithSession.mockReturnValueOnce(late.promise);
		await loadMore().click();

		await pill('Past').click();
		late.resolve(textResponse('gone'));

		await expect.element(testPage.getByText(/More Clients didn't load/)).not.toBeInTheDocument();
	});

	it('does not start the first page again when only the history entry\'s state is rewritten', async () => {
		await setup(undefined, { responder: answerPages });
		await loadMore().click();
		await expect.element(cardLink(clientAt(1).name)).toBeVisible();
		const calls = apiFetchWithSession.mock.calls.length;

		historyState.clientsPages = 2;

		await new Promise((resolve) => { setTimeout(resolve, 50); });
		expect(apiFetchWithSession.mock.calls.length).toBe(calls);
		await expect.element(cardLink(clientAt(1).name)).toBeVisible();
	});
});

describe('Back to the list from a Client', () => {
	const pages = [
		{ items: [clientAt(0)], nextCursor: 'cursor-2', hasMore: true },
		{ items: [clientAt(1)], nextCursor: 'cursor-3', hasMore: true },
		{ items: [clientAt(2)], hasMore: false }
	];
	const answerPages = (_path: string, init?: RequestInit) => {
		const index = Math.max(0, ['', 'cursor-2', 'cursor-3'].indexOf(cursorOf(init)));
		return Promise.resolve(jsonResponse(pages[index]));
	};
	const hubAddress = (index: number) => new URL(`https://example.test${base}/${clientAt(index).clientId}`);
	const place = { pages: 3, scrollY: 120, rowId: clientAt(2).clientId };

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('loads as many pages as were open, then puts focus on the card she came from', async () => {
		historyState.clientsPages = 3;
		await setup(undefined, { responder: answerPages });

		await expect.element(cardLink(clientAt(2).name)).toBeVisible();
		expect(requestUrls()).toEqual([`/api${base}`, `/api${base}/list`, `/api${base}/list`]);
		expect(sentRequests(apiFetchWithSession).map(([, init]) => cursorOf(init))).toEqual(['', 'cursor-2', 'cursor-3']);
		navigation.onMove!(cameFrom('clients/[clientId]', clientAt(2).clientId));

		await expect.element(cardLink(clientAt(2).name)).toHaveFocus();
	});

	it('puts focus on the card of the Client whose care was open', async () => {
		await setup();
		const inCare = defined(clients.find((client) => (client.openEngagements?.length ?? 0) > 0));
		await expect.element(cardLink(inCare.name)).toBeVisible();

		navigation.onMove!(cameFrom('engagements/[engagementId]', defined(inCare.openEngagements?.[0]).engagementId));

		await expect.element(cardLink(inCare.name)).toHaveFocus();
	});

	it('puts focus on the card the reader pressed when the care it was left from is no longer under way', async () => {
		await setup();
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();

		keptPlace().restore({ ...place, pages: 1, rowId: clientAt(0).clientId });
		navigation.onMove!(cameFrom('engagements/[engagementId]', 'care-that-ended'));

		await expect.element(cardLink(clientAt(0).name)).toHaveFocus();
	});

	it('puts focus on the result line when the Client she left is not on the loaded pages', async () => {
		await setup();
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();

		navigation.onMove!(cameFrom('engagements/[engagementId]', 'care-not-loaded'));

		await expect.element(testPage.getByRole('status').filter({ hasText: /Clients?$/ })).toHaveFocus();
	});

	it('puts focus on the result line when a filter changed the address, but not on arrival', async () => {
		await setup();
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		navigation.onMove!({});
		pageState.url.searchParams.set('needs', 'true');
		await expect.element(pill('Needs you')).toBeChecked();

		navigation.onMove!({});

		await expect.element(testPage.getByRole('status').filter({ hasText: /Clients?$/ })).toHaveFocus();
	});

	it('caps the restore at five pages', async () => {
		historyState.clientsPages = 40;
		await setup(undefined, {
			responder: (_path, init) => {
				const number = Number(/cursor-(\d+)/.exec(cursorOf(init))?.[1] ?? 1);
				return Promise.resolve(jsonResponse({ items: [{ ...clientAt(0), clientId: `c-${number}` }], nextCursor: `cursor-${number + 1}`, hasMore: true }));
			}
		});

		await expect.element(loadMore()).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledTimes(5);
	});

	it('keeps the pages open, how far down she was and the Client she left for', async () => {
		await setup(undefined, { responder: answerPages });
		await loadMore().click();
		await expect.element(cardLink(clientAt(1).name)).toBeVisible();

		navigation.onBefore({ to: { url: hubAddress(1) } });

		expect(keptPlace().capture()).toEqual({ pages: 2, scrollY: window.scrollY, rowId: clientAt(1).clientId });
	});

	it('scrolls back to where she was once the pages have landed', async () => {
		const scrollTo = vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => {});
		historyState.clientsPages = 3;
		await setup(undefined, { responder: answerPages });
		keptPlace().restore(place);

		await expect.element(cardLink(clientAt(2).name)).toBeVisible();
		await vi.waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 120));
	});

	it('scrolls when the place arrives after the pages have landed', async () => {
		const scrollTo = vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => {});
		historyState.clientsPages = 3;
		await setup(undefined, { responder: answerPages });
		await expect.element(cardLink(clientAt(2).name)).toBeVisible();

		keptPlace().restore(place);

		await vi.waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 120));
		await expect.element(cardLink(clientAt(2).name)).toHaveFocus();
	});

	it('drops the place when the read fails', async () => {
		const scrollTo = vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => {});
		await setup(textResponse('no'));
		keptPlace().restore(place);
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).toBeVisible();

		expect(scrollTo).not.toHaveBeenCalled();
	});

	it('drops the place when she moves to another view before the pages land', async () => {
		const scrollTo = vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => {});
		historyState.clientsPages = 3;
		await setup(undefined, { responder: answerPages });
		keptPlace().restore(place);
		navigation.onBefore({ to: { url: new URL(`https://example.test${base}?all=true`) } });

		await expect.element(cardLink(clientAt(2).name)).toBeVisible();
		expect(scrollTo).not.toHaveBeenCalled();
	});
});

describe('the result line', () => {
	it('says how many Clients there are, for a screen reader, and not on screen', async () => {
		await setup();

		await expect.element(testPage.getByRole('status').filter({ hasText: '4 Clients' })).toBeInTheDocument();
	});

	it('says the whole count where more are to come', async () => {
		await setup(jsonResponse({ items: [clientAt(0)], hasMore: true, nextCursor: 'cursor-2', clientCount: 41 }));

		await expect.element(testPage.getByRole('status').filter({ hasText: '41 Clients' })).toBeInTheDocument();
	});

	it('says "1 Client" for one', async () => {
		await setup(jsonResponse({ items: [clientAt(0)], hasMore: false }));

		await expect.element(testPage.getByRole('status').filter({ hasText: '1 Client' })).toBeInTheDocument();
	});
});

describe('a typical agency page', () => {
	it('draws a card for every Client on it', async () => {
		await setup(undefined, { responder: (path) => Promise.resolve(typical.respond!(path)), doulas });

		await expect.element(testPage.getByRole('list').first()).toBeVisible();
		expect(testPage.getByRole('listitem').elements().length).toBeGreaterThanOrEqual(8);
	});
});

describe('the pills for a contractor Doula', () => {
	it('draw the same three, and no Doula pill', async () => {
		await setup(undefined, { isContractor: true });

		await expect.element(pill('Needs you')).toBeVisible();
		await expect.element(pill('Priya Raman')).not.toBeInTheDocument();
	});
});

describe('while a newer filter loads', () => {
	it('keeps the cards on screen, marked busy, until the new first page lands', async () => {
		await setup();
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();
		const slow = Promise.withResolvers<Response>();
		apiFetchWithSession.mockReturnValueOnce(slow.promise);

		pageState.url.searchParams.set('needs', 'true');
		await pill('Needs you').click();
		await vi.waitFor(() => expect(document.querySelector('.groups')?.getAttribute('aria-busy')).toBe('true'));
		await expect.element(cardLink(clientAt(0).name)).toBeVisible();

		slow.resolve(jsonResponse({ items: [clientAt(3)], hasMore: false }));
		await expect.element(cardLink(clientAt(3).name)).toBeVisible();
	});
});

const clearSearch = () => testPage.getByRole('button', { name: 'Clear search' });

describe('clearing the Client search', () => {

	it('empties a name that was only typed, asks for nothing, and keeps focus in the field', async () => {
		await setup();
		await search().fill('Ear');

		await clearSearch().click();

		await expect.element(search()).toHaveValue('');
		await expect.element(search()).toHaveFocus();
		await expect.element(clearSearch()).not.toBeInTheDocument();
		expect(goto).not.toHaveBeenCalled();
	});

	it('goes back to the whole list for an applied name, with the name in no address', async () => {
		pageState.state = { clientsName: 'Early' };
		await setup();
		await expect.element(search()).toHaveValue('Early');

		await clearSearch().click();

		expect(goto).toHaveBeenCalledWith(base, { state: { clientsName: '' }, replaceState: false, reset: false });
		await expect.element(search()).toHaveFocus();
	});

	it('has one button named "Search", 44px at least', async () => {
		await setup();
		const button = testPage.getByRole('button', { name: 'Search', exact: true });

		await expect.element(button).toBeVisible();
		const box = button.element().getBoundingClientRect();
		expect(box.width).toBeGreaterThanOrEqual(44);
		expect(box.height).toBeGreaterThanOrEqual(44);
	});
});
