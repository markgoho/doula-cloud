import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { ClientSearchMatch, ClientSearchFields } from '#lib/client.js';
import { takeIntakeHandoff } from '#lib/intakeHandoff.js';
import { intakeDraft } from '#lib/intakeDraft.svelte.js';
import { wasOpenedFromSearch } from '#lib/clientSearchStore.js';
import Page from './+page.svelte';
import { forgetSearch, recallSearch, rememberSearch } from './searchMemory.js';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { toPageState } from '../../../../routeFixture.js';
import { fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';

/*
 * The `page` this screen reads comes from the route's own fixture
 * (#596), the same installation, through the same `toPageState`, as
 * `route-continuum.svelte.spec.ts`. `vi.mock` is hoisted above every
 * import, so `pageState` is declared empty and filled once the imports
 * have run.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const { practiceId } = fixture.params;
// The load's own `data.isContractor` -- what `+page.ts` hands the route
// as a prop, not `page.data` -- so it is not part of `toPageState` and is
// installed by `setup()` below instead, per test.
const fixtureData = fixture.props?.data as { isContractor: boolean };

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

const adaMatch: ClientSearchMatch = {
	matched: ['name'],
	latestCare: { kind: 'birth', state: 'active', doulaNames: ['Priya Raman'] },
	id: 'client-2',
	givenName: 'Ada',
	familyName: 'Byron',
	preferredName: '',
	createdAt: '2024-03-04T15:00:00Z',
	engagements: [{ engagementId: 'engagement-1', kind: 'birth', status: 'active', createdAt: '2024-01-01' }]
};

/*
 * #1835: the screen asks SvelteKit which screen it was opened from.
 * There is no router in this spec, so the mock keeps the callback the
 * screen registers, and `arriveFrom` calls it the way SvelteKit does as
 * the screen mounts.
 */
const navigation = vi.hoisted(() => ({
	afterNavigate: undefined as
		| ((navigation: { from: { route: { id: string } } | null; type?: string }) => void)
		| undefined
}));
vi.mock('$app/navigation', () => ({
	afterNavigate: (callback: typeof navigation.afterNavigate) => {
		navigation.afterNavigate = callback;
	}
}));

/** `undefined` for a first load, which SvelteKit reports as a `from` of
 * null: no screen opened this one. */
function arriveFrom(routeId?: string, type = 'link'): void {
	// eslint-disable-next-line unicorn/no-null -- SvelteKit's own shape for a first load
	navigation.afterNavigate?.({ from: routeId === undefined ? null : { route: { id: routeId } }, type });
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	navigation.afterNavigate = undefined;
	intakeDraft.clear();
	forgetSearch();
	sessionStorage.clear();
});

// The generated `data` prop merges practices/[practiceId]/+layout.ts's
// `session` (#835) into +page.ts's own ContractorGate, the way SvelteKit
// really does at runtime -- this route never reads it, but rendering the
// component directly still needs the full merged shape.
async function setup(isContractor = fixtureData.isContractor, canJoin = false) {
	await render(Page, {
		data: {
			isContractor,
			isOwner: false,
			canJoin,
			session: { practiceId, staffId: 'staff-1', practiceName: 'Riverside Doula Collective', roles: [], isContractor, timezone: 'America/New_York' }
		}
	});
}

const searchPath = `/api/practices/${practiceId}/clients/search`;
const intakeDoor = `/practices/${practiceId}/clients/new`;
const blankFields: ClientSearchFields = { name: '', dateOfBirth: '', email: '', phone: '' };

/*
 * #1829: the request URL carries no Client field -- what was typed is in
 * the body of a POST. Returns the URL and the parsed body of one call.
 */
function request(callIndex = 0): { url: string; method: string; body: unknown } {
	const [url, init] = apiFetchWithSession.mock.calls[callIndex] as [string, RequestInit];
	return { url, method: init.method ?? 'GET', body: JSON.parse(init.body as string) };
}

function stay(event: Event): void {
	event.preventDefault();
}

/*
 * Follows "Add a new Client" and returns what it handed to intake
 * (#1829). The click's navigation is stopped after the link's own
 * handler runs, so the test page stays where it is.
 */
async function followAddNewClient(): Promise<ClientSearchFields | undefined> {
	const link = testPage.getByRole('link', { name: 'Add a new Client' });
	await expect.element(link).toHaveAttribute('href', intakeDoor);
	document.addEventListener('click', stay);
	try {
		await link.click();
	} finally {
		document.removeEventListener('click', stay);
	}
	return takeIntakeHandoff(practiceId);
}

async function searchForAda() {
	apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [adaMatch], moreCount: 0 }));
	await setup();
	await testPage.getByLabelText('Name').fill('Ada');
	await testPage.getByRole('button', { name: 'Search' }).click();
	return testPage.getByRole('heading', { level: 2, name: '1 match' });
}

async function searchByName(name: string) {
	await testPage.getByLabelText('Name').fill(name);
	await testPage.getByRole('button', { name: 'Search' }).click();
}

async function searchByBirthDate(month: string, day: string, year: string) {
	await testPage.getByLabelText('Month').fill(month);
	await testPage.getByLabelText('Day').fill(day);
	await testPage.getByLabelText('Year').fill(year);
	await testPage.getByRole('button', { name: 'Search' }).click();
}

describe('the search that fronts intake (#498)', () => {
	it('refuses a search with nothing typed, naming the reason and moving focus to it', async () => {
		await setup();

		await testPage.getByRole('button', { name: 'Search' }).click();

		await expect
			.element(testPage.getByRole('link', { name: 'Type a name, a date of birth, an email address or a phone number.' }))
			.toBeVisible();
		expect(document.activeElement?.textContent).toContain('There is a problem');
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('runs on name, date of birth, email and phone -- whatever the staff member has', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [], moreCount: 0 }));
		await setup();

		await testPage.getByLabelText('Name').fill('Ada');
		await testPage.getByLabelText('Month').fill('12');
		await testPage.getByLabelText('Day').fill('10');
		await testPage.getByLabelText('Year').fill('1815');
		await testPage.getByLabelText('Email address').fill('ada@example.com');
		await testPage.getByLabelText('Phone number').fill('555-0100');
		await testPage.getByRole('button', { name: 'Search' }).click();

		expect(request()).toEqual({
			url: searchPath,
			method: 'POST',
			body: { name: 'Ada', dateOfBirth: '1815-12-10', email: 'ada@example.com', phone: '555-0100' }
		});
	});

	it('prints each result\'s name and history unrestricted, linking to the Client detail hub (#494)', async () => {
		const heading = await searchForAda();

		await expect.element(heading).toBeVisible();
		// #2143: the full name is the link, and one line under it says when
		// the record was added and when the Client was last cared for.
		await expect
			.element(testPage.getByRole('link', { name: 'Ada Byron' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/client-2`);
		await expect.element(testPage.getByText('Matched the name Ada Byron')).toBeVisible();
		await expect.element(testPage.getByText('Client since Mar 2024 · Birth care is active with Priya Raman')).toBeVisible();
		// The contact rows are gone, so a blank one draws no dash.
		await expect.element(testPage.getByText('—', { exact: true })).not.toBeInTheDocument();
		// A client-side result set moves no focus on its own -- the results
		// heading takes it (Heading's own `focusOnAppearing`), so a screen
		// reader announces the count.
		await expect.element(heading).toHaveFocus();
	});

	// #2143: the heading is keyed on each completed search, so a repeat
	// search with the same count takes focus back and is announced again.
	it('moves focus back to the results heading on a repeat search', async () => {
		const heading = await searchForAda();
		await expect.element(heading).toHaveFocus();

		await testPage.getByRole('button', { name: 'Search' }).click();
		await expect.element(heading).toHaveFocus();
		expect(apiFetchWithSession).toHaveBeenCalledTimes(2);
	});

	/*
	 * #2005: a new Client can share a name with one already on file, so a
	 * match is never a dead end. The way on is under the matches, after
	 * the reader has looked at them, as the drawing has it.
	 */
	it('offers to add a new Client under the matches when there are any, carrying what was typed', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [adaMatch], moreCount: 0 }));
		await setup();

		await testPage.getByLabelText('Name').fill('Ada Byron');
		await testPage.getByLabelText('Phone number').fill('555-0100');
		await testPage.getByRole('button', { name: 'Search' }).click();

		await expect.element(testPage.getByText('Not the right Client?')).toBeVisible();
		const lastMatch = testPage.getByRole('link', { name: 'Ada Byron' }).element();
		const addNew = testPage.getByRole('link', { name: 'Add a new Client' }).element();
		expect(lastMatch.compareDocumentPosition(addNew) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(await followAddNewClient()).toEqual({ ...blankFields, name: 'Ada Byron', phone: '555-0100' });
	});

	// "None of these", as the drawing has it, only where there is more
	// than one to be none of.
	it('asks whether none of several matches is the right Client', async () => {
		const sara: ClientSearchMatch = { ...adaMatch, id: 'client-3', givenName: 'Ada', familyName: 'Lovelace' };
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [adaMatch, sara], moreCount: 0 }));
		await setup();

		await testPage.getByLabelText('Name').fill('Ada');
		await testPage.getByRole('button', { name: 'Search' }).click();

		await expect.element(testPage.getByText('None of these is the right Client?')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add a new Client' })).toBeVisible();
	});

	it('offers to start intake on an empty result set, carrying the typed name (#497)', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [], moreCount: 0 }));
		await setup();

		await testPage.getByLabelText('Name').fill('Nadia Haddad');
		await testPage.getByRole('button', { name: 'Search' }).click();

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'No Clients match.' })).toBeVisible();
		await expect.element(testPage.getByText('You will type the name on the next page.')).toBeVisible();
		await expect.element(testPage.getByText(/goes into Given name/)).not.toBeInTheDocument();
		expect(await followAddNewClient()).toEqual({ ...blankFields, name: 'Nadia Haddad' });
	});

	it('says a one-word name goes into Given name on the next page (#1716)', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [], moreCount: 0 }));
		await setup();

		await searchByName('Nadia');

		await expect.element(testPage.getByText('The name goes into Given name on the next page.')).toBeVisible();
	});

	it('promises nothing about a name when only a phone number was typed', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [], moreCount: 0 }));
		await setup();

		await testPage.getByLabelText('Phone number').fill('585 555 0123');
		await testPage.getByRole('button', { name: 'Search' }).click();

		await expect.element(testPage.getByText('Nothing at this Practice matches what was typed. Add a new Client instead.')).toBeVisible();
		await expect.element(testPage.getByText(/on the next page/)).not.toBeInTheDocument();
	});

	it('clears the last result when the next search is refused before it is sent', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [], moreCount: 0 }));
		await setup();
		await searchByName('Nadia');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'No Clients match.' })).toBeVisible();

		await searchByBirthDate('13', '40', '1988');

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'No Clients match.' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: 'Add a new Client' })).not.toBeInTheDocument();
		await expect.element(testPage.getByLabelText('Month')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(testPage.getByLabelText('Day')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(testPage.getByLabelText('Year')).not.toHaveAttribute('aria-invalid', 'true');
		await expect
			.element(testPage.getByRole('link', { name: 'Month must be between 1 and 12, and day between 1 and 31' }))
			.toHaveAttribute('href', '#client-search-date-of-birth-month');
	});

	it('brings the results heading and the first result into view after a search', async () => {
		await testPage.viewport(400, 360);
		const many = Array.from({ length: 8 }, (_, index) => ({ ...adaMatch, id: `client-${index + 10}`, givenName: index === 0 ? 'Ada' : `Ada${index}` }));
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: many, moreCount: 0 }));
		await setup();

		await testPage.getByLabelText('Name').fill('Ada');
		await testPage.getByRole('button', { name: 'Search' }).click();

		const heading = testPage.getByRole('heading', { level: 2, name: '8 matches' });
		await expect.element(heading).toBeVisible();
		const link = testPage.getByRole('link', { name: 'Ada Byron' }).first();
		await vi.waitFor(() => {
			const top = heading.element().getBoundingClientRect().top;
			const linkBottom = link.element().getBoundingClientRect().bottom;
			expect(top).toBeGreaterThanOrEqual(0);
			expect(top).toBeLessThan(window.innerHeight / 2);
			expect(linkBottom).toBeLessThanOrEqual(window.innerHeight);
		});
	});

	/*
	 * A staff member with nothing but a phone number searches on it and
	 * finds no one. Carrying only the name would lose the one thing she
	 * had -- ADR-0017's "searching costs nothing" holds for every key.
	 */
	it('carries a phone-only search into intake', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [], moreCount: 0 }));
		await setup();

		await testPage.getByLabelText('Phone number').fill('555-0100');
		await testPage.getByRole('button', { name: 'Search' }).click();

		expect(await followAddNewClient()).toEqual({ ...blankFields, phone: '555-0100' });
	});

	it('carries every key that was typed, not only the name', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [], moreCount: 0 }));
		await setup();

		await testPage.getByLabelText('Name').fill('Nadia');
		await testPage.getByLabelText('Month').fill('2');
		await testPage.getByLabelText('Day').fill('11');
		await testPage.getByLabelText('Year').fill('1994');
		await testPage.getByLabelText('Email address').fill('nadia@example.com');
		await testPage.getByLabelText('Phone number').fill('555-0100');
		await testPage.getByRole('button', { name: 'Search' }).click();

		expect(await followAddNewClient()).toEqual({
			name: 'Nadia',
			dateOfBirth: '1994-02-11',
			email: 'nadia@example.com',
			phone: '555-0100'
		});
	});

	/*
	 * #807: the same Postel's Law tolerance intake accepts -- one or two
	 * digits for the month and the day, two or four for the year -- so a
	 * date typed the way it is remembered still reaches the endpoint as
	 * the "YYYY-MM-DD" `client.SearchHandler` reads.
	 */
	it('accepts a one-digit month and a two-digit year, and composes both ways', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [], moreCount: 0 }));
		await setup();

		await testPage.getByLabelText('Month').fill('3');
		await testPage.getByLabelText('Day').fill('12');
		await testPage.getByLabelText('Year').fill('88');
		await testPage.getByRole('button', { name: 'Search' }).click();

		expect(request().body).toEqual({ ...blankFields, dateOfBirth: '1988-03-12' });
		expect(await followAddNewClient()).toEqual({ ...blankFields, dateOfBirth: '1988-03-12' });
	});

	/*
	 * The boxes feed two readers -- the search, and the link a miss offers
	 * into intake, which hands over whatever is typed when it is followed.
	 * A date snapshotted at submit would leave that link carrying the
	 * previous one beside the current name.
	 */
	it('carries the date currently in the boxes into intake, not the one the last search ran on', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [], moreCount: 0 }));
		await setup();

		await testPage.getByLabelText('Month').fill('2');
		await testPage.getByLabelText('Day').fill('11');
		await testPage.getByLabelText('Year').fill('1994');
		await testPage.getByRole('button', { name: 'Search' }).click();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'No Clients match.' })).toBeVisible();

		await testPage.getByLabelText('Year').fill('1995');

		expect(await followAddNewClient()).toEqual({ ...blankFields, dateOfBirth: '1995-02-11' });
	});

	it('refuses a date that is not one, announcing it once and linking to the box that has to change', async () => {
		await setup();

		await testPage.getByLabelText('Month').fill('13');
		await testPage.getByLabelText('Day').fill('12');
		await testPage.getByLabelText('Year').fill('1988');
		await testPage.getByRole('button', { name: 'Search' }).click();

		await expect
			.element(testPage.getByRole('link', { name: 'Month must be between 1 and 12' }))
			.toHaveAttribute('href', '#client-search-date-of-birth-month');
		// Announced once, from the group's own fieldset -- and the month is
		// the box marked, not all three.
		const group = testPage.getByRole('group', { name: 'Date of birth' });
		await expect.element(group.getByRole('alert')).toHaveTextContent('Month must be between 1 and 12');
		await expect.element(testPage.getByLabelText('Month')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(testPage.getByLabelText('Day')).not.toHaveAttribute('aria-invalid', 'true');
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('surfaces a refusal as a readable message rather than a raw crash -- e.g. a contractor\'s 403 (#501)', async () => {
		apiFetchWithSession.mockResolvedValue(
			jsonResponse('a contractor doula does not search for clients at a practice she contracts for', 403)
		);
		await setup();

		await testPage.getByLabelText('Name').fill('Ada');
		await testPage.getByRole('button', { name: 'Search' }).click();

		await expect
			.element(testPage.getByText('a contractor doula does not search for clients at a practice she contracts for'))
			.toBeVisible();
	});
});

/*
 * #1835: a miss opens the name question, and its Back returns here. The
 * four boxes show what was typed, and the search runs again, so one typo
 * is corrected without retyping the other three. What was typed comes
 * from the intake draft, which the hand-off seeded (#1829): never from a
 * URL.
 */
const nameQuestionRoute = '/practices/[practiceId]/clients/new/name';
const typed: ClientSearchFields = {
	name: 'Nadia Haddad',
	dateOfBirth: '1994-02-11',
	email: 'nadia@example.com',
	phone: '555-0100'
};

function searchedIntoIntake(scope = practiceId): void {
	intakeDraft.start(scope);
	intakeDraft.carry(typed);
}

describe('Back from the name question (#1835)', () => {
	it('shows the four boxes as they were typed, and runs the search again', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ matches: [], moreCount: 0 }));
		searchedIntoIntake();
		await setup();

		arriveFrom(nameQuestionRoute);

		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Nadia Haddad');
		await expect.element(testPage.getByLabelText('Month')).toHaveValue('02');
		await expect.element(testPage.getByLabelText('Day')).toHaveValue('11');
		await expect.element(testPage.getByLabelText('Year')).toHaveValue('1994');
		await expect.element(testPage.getByLabelText('Email address')).toHaveValue('nadia@example.com');
		await expect.element(testPage.getByLabelText('Phone number')).toHaveValue('555-0100');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'No Clients match.' })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledOnce();
		expect(request()).toEqual({ url: searchPath, method: 'POST', body: typed });
	});

	it('opens empty when another screen opened it, such as the Clients list', async () => {
		searchedIntoIntake();
		await setup();

		arriveFrom('/practices/[practiceId]/clients');

		await expect.element(testPage.getByLabelText('Name')).toHaveValue('');
		await expect.element(testPage.getByLabelText('Phone number')).toHaveValue('');
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('opens empty on a first load, which no screen opened', async () => {
		searchedIntoIntake();
		await setup();

		arriveFrom();

		await expect.element(testPage.getByLabelText('Name')).toHaveValue('');
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('opens empty when the name question was reached without a search', async () => {
		intakeDraft.start(practiceId);
		await setup();

		arriveFrom(nameQuestionRoute);

		await expect.element(testPage.getByLabelText('Name')).toHaveValue('');
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it("never fills the boxes from another Practice's draft", async () => {
		searchedIntoIntake('another-practice');
		await setup();

		arriveFrom(nameQuestionRoute);

		await expect.element(testPage.getByLabelText('Name')).toHaveValue('');
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});

async function searchFor(result: { matches: ClientSearchMatch[]; moreCount: number }) {
	apiFetchWithSession.mockResolvedValue(jsonResponse(result));
	await setup();
	await testPage.getByLabelText('Name').fill('Ada');
	await testPage.getByLabelText('Phone number').fill('555-0100');
	await testPage.getByRole('button', { name: 'Search' }).click();
}

async function open(name: string): Promise<void> {
	document.addEventListener('click', stay);
	try {
		await testPage.getByRole('link', { name }).click();
	} finally {
		document.removeEventListener('click', stay);
	}
}

const pairedRecord = {
	id: 'client-9',
	givenName: 'Mary',
	familyName: 'Kate',
	preferredName: '',
	resolvedFields: [],
	engagements: [],
	history: [],
	standing: 'live'
};

async function findFor(canJoin: boolean, detail: Response = jsonResponse(pairedRecord)) {
	apiFetchWithSession.mockImplementation((url: string) =>
		Promise.resolve(
			url.endsWith('/search')
				? jsonResponse({ matches: [adaMatch, { ...adaMatch, id: 'client-9' }], moreCount: 0 })
				: detail
		)
	);
	await setup(false, canJoin);
	await testPage.getByLabelText('Name').fill('Ada');
	await testPage.getByRole('button', { name: 'Search' }).click();
}

function showMoreButton() {
	return testPage.getByRole('button', { name: 'Show more' });
}

const second = { ...adaMatch, id: 'client-30', givenName: 'Ida', familyName: 'Lovelace' };

async function showTheLastPage() {
	apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ matches: [second], moreCount: 0 }));
	await showMoreButton().click();
	await expect.element(testPage.getByRole('link', { name: 'Ida Lovelace' })).toBeVisible();
}

describe('a search with more than one page of results', () => {
	const nextCursor = 'cursor-1';

	async function searchWithMore() {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ matches: [adaMatch], moreCount: 1, nextCursor }));
		await setup();
		await testPage.getByLabelText('Name').fill('Ada');
		await testPage.getByRole('button', { name: 'Search' }).click();
	}

	it('says how many of how many match, with a Show more button and the narrowing advice', async () => {
		await searchWithMore();

		await expect.element(testPage.getByRole('heading', { level: 2, name: '1 of 2 matches' })).toBeVisible();
		await expect.element(showMoreButton()).toBeVisible();
		await expect
			.element(testPage.getByText('1 more Client matches. Add a date of birth or a phone number to narrow it.'))
			.toBeVisible();
	});

	it('adds the next page below the results already shown, asking by cursor with the boxes in the body', async () => {
		await searchWithMore();

		await showTheLastPage();

		await expect.element(testPage.getByRole('link', { name: 'Ada Byron' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: '2 matches' })).toBeVisible();
		await expect.element(showMoreButton()).not.toBeInTheDocument();
		const next = request(1);
		expect(next.method).toBe('POST');
		expect(next.url).toBe(searchPath);
		expect(next.body).toEqual({ ...blankFields, name: 'Ada', cursor: nextCursor });
	});

	it('moves focus to the first Client it added and says how many it added, though Show more is gone', async () => {
		await searchWithMore();

		await showTheLastPage();

		await expect.element(testPage.getByRole('link', { name: 'Ida Lovelace' })).toHaveFocus();
		await expect.element(testPage.getByText('1 more Client shown.')).toBeVisible();
	});

	it('holds a Client once when the next page returns one it already shows', async () => {
		await searchWithMore();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ matches: [adaMatch, second], moreCount: 0 }));

		await showMoreButton().click();

		await expect.element(testPage.getByRole('link', { name: 'Ida Lovelace' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Ada Byron' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: '2 matches' })).toBeVisible();
		await expect.element(testPage.getByText('1 more Client shown.')).toBeVisible();
	});

	it('keeps the pages it loaded when the refresh on coming Back lands with page one only', async () => {
		await searchWithMore();
		await showTheLastPage();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ matches: [adaMatch], moreCount: 1, nextCursor }));

		arriveFrom('/practices/[practiceId]/clients/[clientId]');

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(3));
		await expect.element(testPage.getByRole('heading', { level: 2, name: '2 matches' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Ida Lovelace' })).toBeVisible();
		expect(recallSearch(practiceId)?.result.matches.map((match) => match.id)).toEqual(['client-2', 'client-30']);
		expect(recallSearch(practiceId)?.result.nextCursor).toBeUndefined();
	});

	it('does not let a refresh that lands after Show more overwrite the page Show more added', async () => {
		await searchWithMore();
		let landRefresh: ((response: Response) => void) | undefined;
		apiFetchWithSession.mockReturnValueOnce(new Promise<Response>((resolve) => (landRefresh = resolve)));
		arriveFrom('/practices/[practiceId]/clients/[clientId]');
		await expect.element(showMoreButton()).toBeVisible();

		await showTheLastPage();
		landRefresh?.(jsonResponse({ matches: [adaMatch], moreCount: 1, nextCursor }));

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(3));
		await expect.element(testPage.getByRole('link', { name: 'Ida Lovelace' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Ada Byron' })).toBeVisible();
		await expect.element(showMoreButton()).not.toBeInTheDocument();
	});

	it('refreshes the lines of page one on coming Back and keeps the later pages', async () => {
		await searchWithMore();
		await showTheLastPage();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ matches: [{ ...adaMatch, waitingRequestKinds: ['postpartum'] }], moreCount: 1, nextCursor })
		);

		arriveFrom('/practices/[practiceId]/clients/[clientId]');

		await expect.element(testPage.getByText(/Postpartum asked for, waiting for approval/)).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Ida Lovelace' })).toBeVisible();
	});

	it('asks for the boxes as they were searched, not as they have been edited since', async () => {
		await searchWithMore();
		await testPage.getByLabelText('Name').fill('Someone else');

		await showTheLastPage();

		expect(request(1).body).toEqual({ ...blankFields, name: 'Ada', cursor: nextCursor });
	});

	it('keeps the results shown and says so when the BFF refuses the next page, then shows it on a second try', async () => {
		await searchWithMore();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ code: 'INTERNAL', message: 'internal error' }, 500));

		await showMoreButton().click();

		await expect
			.element(testPage.getByText('We could not show more Clients. The ones above are kept. Try again.'))
			.toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Ada Byron' })).toBeVisible();

		await showTheLastPage();
		await expect
			.element(testPage.getByText('We could not show more Clients.', { exact: false }))
			.not.toBeInTheDocument();
	});

	it('says to check the connection, and keeps the results, when the request never arrived', async () => {
		await searchWithMore();
		apiFetchWithSession.mockRejectedValueOnce(new TypeError('Failed to fetch'));

		await showMoreButton().click();

		await expect.element(testPage.getByText(CONNECTION_PROBLEM)).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Ada Byron' })).toBeVisible();
	});

	it('does not draw Show more on the last page', async () => {
		await searchFor({ matches: [adaMatch], moreCount: 0 });

		await expect.element(testPage.getByRole('heading', { level: 2, name: '1 match' })).toBeVisible();
		await expect.element(showMoreButton()).not.toBeInTheDocument();
	});

	it('holds the pages shown for the reader coming back from a record', async () => {
		await searchWithMore();
		await showTheLastPage();

		const remembered = recallSearch(practiceId);

		expect(remembered?.result.matches.map((match) => match.id)).toEqual(['client-2', 'client-30']);
		expect(remembered?.result.nextCursor).toBeUndefined();
	});

	it('restores the cursor with the remembered results, so Show more still works after Back', async () => {
		rememberSearch({
			practiceId,
			fields: { ...blankFields, name: 'Ada' },
			result: { matches: [adaMatch], moreCount: 1, nextCursor }
		});
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ matches: [adaMatch], moreCount: 1, nextCursor }));
		await setup();

		arriveFrom('/practices/[practiceId]/clients/[clientId]');
		await expect.element(showMoreButton()).toBeVisible();

		await showTheLastPage();
	});
});

describe('a result and the way back to it (#2754)', () => {
	it('says how many more match, and what would narrow them', async () => {
		await searchFor({ matches: [adaMatch], moreCount: 12 });

		await expect
			.element(testPage.getByText('12 more Clients match. Add a date of birth or a phone number to narrow it.'))
			.toBeVisible();
	});

	it('says an erased match was erased, in place of its care', async () => {
		await searchFor({ matches: [{ ...adaMatch, erasedAt: '2026-12-02T15:00:00Z', latestCare: undefined }], moreCount: 0 });

		await expect.element(testPage.getByText('Erased Dec 2, 2026')).toBeVisible();
		await expect.element(testPage.getByText('Matched the name')).not.toBeInTheDocument();
	});

	it('remembers which Client was opened, so the record can link back here', async () => {
		await searchFor({ matches: [adaMatch], moreCount: 0 });

		await open('Ada Byron');

		expect(wasOpenedFromSearch(practiceId, 'client-2')).toBe(true);
	});

	it.each([
		['the record the reader opened', '/practices/[practiceId]/clients/[clientId]', 'link'],
		['the browser Back button', '/practices/[practiceId]/clients/[clientId]/details/phone', 'popstate']
	])('shows the boxes and results as they were on returning by %s', async (_, from, type) => {
		await searchFor({ matches: [adaMatch], moreCount: 0 });
		const calls = apiFetchWithSession.mock.calls.length;

		arriveFrom(from, type);

		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Ada');
		await expect.element(testPage.getByLabelText('Phone number')).toHaveValue('555-0100');
		const heading = testPage.getByRole('heading', { level: 2, name: '1 match' });
		await expect.element(heading).toHaveFocus();
		await expect.element(testPage.getByRole('link', { name: 'Ada Byron' })).toBeVisible();
		await vi.waitFor(() => expect(apiFetchWithSession.mock.calls).toHaveLength(calls + 1));
	});

	it('keeps the results it remembered when they cannot be refreshed', async () => {
		await searchFor({ matches: [adaMatch], moreCount: 0 });
		apiFetchWithSession.mockRejectedValueOnce(new TypeError('Failed to fetch'));

		arriveFrom('/practices/[practiceId]/clients/[clientId]');

		await expect.element(testPage.getByRole('link', { name: 'Ada Byron' })).toBeVisible();
		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(2));
	});

	it('refreshes the lines of the results it shows again, so a request sent meanwhile is on them', async () => {
		await searchFor({ matches: [adaMatch], moreCount: 0 });
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ matches: [{ ...adaMatch, waitingRequestKinds: ['postpartum'] }], moreCount: 0 })
		);

		arriveFrom('/practices/[practiceId]/clients/[clientId]');

		await expect.element(testPage.getByText(/Postpartum asked for, waiting for approval/)).toBeVisible();
		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Ada');
	});

	it('starts empty when the reader arrives from the Clients list, and forgets what it held', async () => {
		await searchFor({ matches: [adaMatch], moreCount: 0 });

		arriveFrom('/practices/[practiceId]/clients');
		await testPage.getByLabelText('Name').fill('Zed');
		arriveFrom('/practices/[practiceId]/clients/[clientId]');

		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Zed');
	});

	it('keeps what was typed and says so when the search is refused', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ error: 'boom' }, 500));
		await setup();
		await testPage.getByLabelText('Name').fill('Ada');

		await testPage.getByRole('button', { name: 'Search' }).click();

		await expect.element(testPage.getByText('We could not search. What you typed is kept. Try again.')).toBeVisible();
		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Ada');
	});

	it('says there is no connection when the request never arrives', async () => {
		apiFetchWithSession.mockRejectedValue(new TypeError('Failed to fetch'));
		await setup();
		await testPage.getByLabelText('Name').fill('Ada');

		await testPage.getByRole('button', { name: 'Search' }).click();

		await expect.element(testPage.getByText('We could not reach the service. Check your connection and try again.')).toBeVisible();
	});

	it('says the service cannot be reached while the device is offline, in the record words', async () => {
		await setup();

		dispatchEvent(new Event('offline'));
		await expect.element(testPage.getByText(CONNECTION_PROBLEM)).toBeVisible();

		dispatchEvent(new Event('online'));
		await expect.element(testPage.getByText(CONNECTION_PROBLEM)).not.toBeInTheDocument();
	});

	it('says the connection words once when a search fails while the device is offline', async () => {
		const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		try {
			apiFetchWithSession.mockRejectedValue(new TypeError('Failed to fetch'));
			await setup();
			await testPage.getByLabelText('Name').fill('Ada');

			await testPage.getByRole('button', { name: 'Search' }).click();

			await expect.element(testPage.getByText(CONNECTION_PROBLEM)).toBeVisible();
			expect(testPage.getByText(CONNECTION_PROBLEM).elements()).toHaveLength(1);
		} finally {
			onLine.mockRestore();
		}
	});

	it('says so before anything is typed when the page opens with no connection, and keeps the form usable', async () => {
		const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		try {
			await setup();

			await expect.element(testPage.getByText(CONNECTION_PROBLEM)).toBeVisible();
			await testPage.getByLabelText('Name').fill('Ada');
			await expect.element(testPage.getByLabelText('Name')).toHaveValue('Ada');
			await expect.element(testPage.getByRole('button', { name: 'Search' })).toBeEnabled();
		} finally {
			onLine.mockRestore();
		}
	});

	it('says which part of an impossible date is wrong, and marks only that box', async () => {
		await setup();

		await searchByBirthDate('12', '40', '1988');

		await expect
			.element(testPage.getByRole('link', { name: 'Day must be between 1 and 31' }))
			.toHaveAttribute('href', '#client-search-date-of-birth-day');
		await expect.element(testPage.getByLabelText('Day')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(testPage.getByLabelText('Month')).not.toHaveAttribute('aria-invalid', 'true');
	});
});

describe('finding the record that is the same person (#2754, ADR-0040)', () => {
	const door = `/practices/${practiceId}/clients/search?for=client-9`;

	beforeEach(() => {
		pageState.url = new URL(`https://example.test${door}`);
	});

	afterEach(() => {
		pageState.url = new URL(fixture.url!);
	});

	it('names no one in the heading when the open record cannot be read, and still finds', async () => {
		await findFor(true, jsonResponse('no', 500));

		await expect.element(testPage.getByRole('heading', { level: 2, name: '1 match' })).toBeVisible();
		await expect.element(testPage.getByText('Find the record that is the same person as')).not.toBeInTheDocument();
	});

	it('links each result to the join page of the open record, and leaves that record out', async () => {
		await findFor(true);

		await expect
			.element(testPage.getByRole('link', { name: 'Ada Byron' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/client-9/details/duplicate?match=client-2`);
		await expect.element(testPage.getByRole('heading', { level: 2, name: '1 match' })).toBeVisible();
		await expect.element(testPage.getByText('Find the record that is the same person as Mary Kate.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add a new Client' })).not.toBeInTheDocument();
	});

	it('draws no result line before a search has run, even when the reader had searched before', async () => {
		rememberSearch({
			practiceId,
			fields: { ...blankFields, name: 'Mary' },
			result: { matches: [{ ...adaMatch, id: 'client-9' }], moreCount: 0 }
		});
		apiFetchWithSession.mockResolvedValue(jsonResponse(pairedRecord));
		await setup(false, true);

		arriveFrom('/practices/[practiceId]/clients/[clientId]');

		await expect.element(testPage.getByText('Find the record that is the same person as Mary Kate.')).toBeVisible();
		await expect.element(testPage.getByText('No Clients match.')).not.toBeInTheDocument();
		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Mary Kate');
	});

	it('fills the Name box with the open Client\'s name, and keeps what the reader types over it out of the address', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse(pairedRecord));
		await setup(false, true);

		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Mary Kate');
		await testPage.getByLabelText('Name').fill('Mary');
		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Mary');
		expect(location.href).not.toContain('Mary');
		expect(pageState.url.href).not.toContain('Mary');
	});

	it('is an ordinary search for a reader who may not join records', async () => {
		await findFor(false);

		await expect
			.element(testPage.getByRole('link', { name: 'Ada Byron' }).first())
			.toHaveAttribute('href', `/practices/${practiceId}/clients/client-2`);
	});
});

describe("the contractor's Add a Client door (#501, ADR-0017)", () => {
	it('shows the explainer instead of the search screen, and never calls the search API', async () => {
		await setup(true);

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Add a Client' })).toBeVisible();
		await expect.element(testPage.getByLabelText('Name')).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('names the actual mechanism -- work arrives as an Offer', async () => {
		await setup(true);

		await expect.element(testPage.getByText('reaches you as an Offer', { exact: false })).toBeVisible();
	});

	it('links to plain /signup, keyboard-reachable as an ordinary link', async () => {
		await setup(true);

		await expect
			.element(testPage.getByRole('link', { name: 'Set up a Practice' }))
			.toHaveAttribute('href', '/signup');
	});

	it('leaves the search screen (#498) unchanged for an Owner, Admin or employee Doula', async () => {
		await setup(false);

		await expect.element(testPage.getByRole('heading', { level: 1, name: fixture.readyText })).toBeVisible();
		await expect.element(testPage.getByLabelText('Name')).toBeVisible();
	});
});
