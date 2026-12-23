import { sentJson } from '#testing/sentRequests.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { ClientSearchMatch, ClientSearchFields } from '#lib/client.js';
import Page from './+page.svelte';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { toPageState } from '../../../../routeFixture.js';
import { fixture } from './page.fixture.js';
import { defined } from '#testing/defined.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

/*
 * The `page` this screen reads comes from the route's own fixture
 * (#596), the same installation, through the same `toPageState`, as
 * `route-continuum.svelte.spec.ts`. `vi.mock` is hoisted above every
 * import, so `pageState` is declared empty and filled once the imports
 * have run.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

const practiceId = defined(fixture.params['practiceId']);
// The load's own `data.pairedId` -- what `+page.ts` hands the route as a
// prop, not `page.data`.
const fixtureData = fixture.props?.data as { pairedId: string };
const { pairedId } = fixtureData;

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const adaMatch: ClientSearchMatch = {
	matched: ['name'],
	partialName: false,
	matchedLegalName: false,
	latestCare: { kind: 'birth', state: 'active', doulaNames: ['Priya Raman'] },
	id: 'client-2',
	givenName: 'Ada',
	familyName: 'Byron',
	preferredName: '',
	createdAt: '2024-03-04T15:00:00Z',
	engagements: [{ engagementId: 'engagement-1', kind: 'birth', status: 'active', createdAt: '2024-01-01' }]
};

const pairedRecord = {
	id: pairedId,
	givenName: 'Mary',
	familyName: 'Kate',
	preferredName: '',
	resolvedFields: [],
	engagements: [],
	standing: 'live'
};

const searchPath = `/api/practices/${practiceId}/clients/search`;
const blankFields: ClientSearchFields = { name: '', dateOfBirth: '', email: '', phone: '' };

interface Answers {
	search?: { matches: ClientSearchMatch[]; moreCount: number; nextCursor?: string };
	/**
	 * What the open Client's record read answers; unreadable unless given.
	 */
	detail?: () => Response;
}

/*
 * Every request goes through here: the search answers with `search`, and
 * the read of the open Client's record, which the screen makes as it
 * opens, answers with `detail`.
 */
function answer({ search = { matches: [], moreCount: 0 }, detail = () => jsonResponse('no', 500) }: Answers = {}): void {
	apiFetchWithSession.mockImplementation((url: string) =>
		Promise.resolve(url.endsWith('/search') ? jsonResponse(search) : detail())
	);
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	answer();
	sessionStorage.clear();
});

async function setup(answers?: Answers) {
	if (answers) answer(answers);
	await render(Page, {
		data: {
			...fixtureData,
			session: { practiceId, staffId: 'staff-1', practiceName: 'Riverside Doula Collective', roles: [], isContractor: false, timezone: 'America/New_York', onCallChangesAt: '08:00' }
		}
	});
}

/*
 * #1829: the request URL carries no Client field -- what was typed is in
 * the body of a POST. Returns the URL and the parsed body of one search.
 */
function searchRequests(): { url: string; method: string; body: unknown }[] {
	return apiFetchWithSession.mock.calls
		.filter(([url]) => url.endsWith('/search'))
		.map(([url, init]) => ({ url, method: init?.method ?? 'GET', body: sentJson(init) }));
}

function request(callIndex = 0): { url: string; method: string; body: unknown } {
	return defined(searchRequests()[callIndex]);
}

async function searchWithNoSignal(): Promise<void> {
	await setup();
	apiFetchWithSession.mockRejectedValue(new TypeError('Failed to fetch'));
	await testPage.getByLabelText('Name').fill('Ada');
	await testPage.getByRole('button', { name: 'Search' }).click();
}

async function searchForAda() {
	await setup({ search: { matches: [adaMatch], moreCount: 0 } });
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

describe('finding the same Client (#2754, #3618)', () => {
	it('is titled Find the same Client, and offers no way to add one', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Find the same Client' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add a new Client' })).not.toBeInTheDocument();
	});

	it('refuses a search with nothing typed, naming the reason and moving focus to it', async () => {
		await setup();

		await testPage.getByRole('button', { name: 'Search' }).click();

		await expect
			.element(testPage.getByRole('link', { name: 'Type a name, a date of birth, an email address or a phone number.' }))
			.toBeVisible();
		expect(document.activeElement?.textContent).toContain('There is a problem');
		expect(searchRequests()).toHaveLength(0);
	});

	it('runs on name, date of birth, email and phone -- whatever the staff member has', async () => {
		await setup();

		await testPage.getByLabelText('Name').fill('Ada');
		await testPage.getByLabelText('Month').fill('12');
		await testPage.getByLabelText('Day').fill('10');
		await testPage.getByLabelText('Year').fill('1815');
		await testPage.getByLabelText('Email address').fill('ada@example.com');
		await testPage.getByLabelText('Phone number').fill('585 555 0100');
		await testPage.getByRole('button', { name: 'Search' }).click();

		expect(request()).toEqual({
			url: searchPath,
			method: 'POST',
			body: { name: 'Ada', dateOfBirth: '1815-12-10', email: 'ada@example.com', phone: '585 555 0100' }
		});
	});

	it("prints each result's name and history, linking to the join page of the open record (#494)", async () => {
		const heading = await searchForAda();

		await expect.element(heading).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Ada Byron' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/${pairedId}/details/duplicate?match=client-2`);
		await expect.element(testPage.getByText('Matched name')).toBeVisible();
		await expect.element(testPage.getByText('Client since Mar 2024')).toBeVisible();
		await expect.element(testPage.getByText('Care Birth, active')).toBeVisible();
		await expect.element(testPage.getByText('Doula Priya Raman')).toBeVisible();
		await expect.element(testPage.getByText('—', { exact: true })).not.toBeInTheDocument();
		// A client-side result set moves no focus on its own -- the results
		// heading takes it (Heading's own `focusOnAppearing`), so a screen
		// reader announces the count.
		await expect.element(heading).toHaveFocus();
		await expect.element(testPage.getByRole('link', { name: 'Add a new Client' })).not.toBeInTheDocument();
	});

	// #2143: the heading is keyed on each completed search, so a repeat
	// search with the same count takes focus back and is announced again.
	it('moves focus back to the results heading on a repeat search', async () => {
		const heading = await searchForAda();
		await expect.element(heading).toHaveFocus();

		await testPage.getByRole('button', { name: 'Search' }).click();
		await expect.element(heading).toHaveFocus();
		expect(searchRequests()).toHaveLength(2);
	});

	it('says no Clients match, with nothing to add, on an empty result set', async () => {
		await setup();

		await searchByName('Nadia Haddad');

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'No Clients match.' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add a new Client' })).not.toBeInTheDocument();
	});

	it('leaves the open record out of the results', async () => {
		await setup({ search: { matches: [adaMatch, { ...adaMatch, id: pairedId }], moreCount: 0 } });

		await searchByName('Ada');

		await expect.element(testPage.getByRole('heading', { level: 2, name: '1 match' })).toBeVisible();
	});

	it('clears the last result when the next search is refused before it is sent', async () => {
		await setup();
		await searchByName('Nadia');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'No Clients match.' })).toBeVisible();

		await searchByBirthDate('13', '40', '1988');

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'No Clients match.' })).not.toBeInTheDocument();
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
		await setup({ search: { matches: many, moreCount: 0 } });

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
	 * #807: the same Postel's Law tolerance intake accepts -- one or two
	 * digits for the month and the day, two or four for the year -- so a
	 * date typed the way it is remembered still reaches the endpoint as
	 * the "YYYY-MM-DD" `client.SearchHandler` reads.
	 */
	it('accepts a one-digit month and a two-digit year, and composes both ways', async () => {
		await setup();

		await searchByBirthDate('3', '12', '88');

		expect(request().body).toEqual({ ...blankFields, dateOfBirth: '1988-03-12' });
	});

	it('refuses a date that is not one, announcing it once and linking to the box that has to change', async () => {
		await setup();

		await searchByBirthDate('13', '12', '1988');

		await expect
			.element(testPage.getByRole('link', { name: 'Month must be between 1 and 12' }))
			.toHaveAttribute('href', '#client-search-date-of-birth-month');
		// Announced once, from the group's own fieldset -- and the month is
		// the box marked, not all three.
		const group = testPage.getByRole('group', { name: 'Date of birth' });
		await expect.element(group.getByRole('alert')).toHaveTextContent('Month must be between 1 and 12');
		await expect.element(testPage.getByLabelText('Month')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(testPage.getByLabelText('Day')).not.toHaveAttribute('aria-invalid', 'true');
		expect(searchRequests()).toHaveLength(0);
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

	it("surfaces a refusal as a readable message rather than a raw crash -- e.g. a contractor's 403 (#501)", async () => {
		await setup();
		apiFetchWithSession.mockResolvedValue(
			jsonResponse('a contractor doula does not search for clients at a practice she contracts for', 403)
		);

		await searchByName('Ada');

		await expect
			.element(testPage.getByText('a contractor doula does not search for clients at a practice she contracts for'))
			.toBeVisible();
	});
});

function showMoreButton() {
	return testPage.getByRole('button', { name: 'Show more' });
}

describe('a search with more than one page of results', () => {
	const nextCursor = 'cursor-1';

	async function searchWithMore() {
		await setup({ search: { matches: [adaMatch], moreCount: 1, nextCursor } });
		await testPage.getByLabelText('Name').fill('Ada');
		await testPage.getByRole('button', { name: 'Search' }).click();
	}

	const second = { ...adaMatch, id: 'client-30', givenName: 'Ida', familyName: 'Lovelace' };

	async function showTheLastPage() {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ matches: [second], moreCount: 0 }));
		await showMoreButton().click();
		await expect.element(testPage.getByRole('link', { name: 'Ida Lovelace' })).toBeVisible();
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
		await searchForAda();

		await expect.element(showMoreButton()).not.toBeInTheDocument();
	});
});

describe('a result and its failures (#2754)', () => {
	it('says how many more match, and what would narrow them', async () => {
		await setup({ search: { matches: [adaMatch], moreCount: 12 } });
		await searchByName('Ada');

		await expect
			.element(testPage.getByText('12 more Clients match. Add a date of birth or a phone number to narrow it.'))
			.toBeVisible();
	});

	it('says no Clients match, with no link to the join page, when only an erased record would have', async () => {
		await setup();
		await searchByName('Erased');

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'No Clients match.' })).toHaveFocus();
		expect(testPage.getByRole('link').elements().filter((link) => link.getAttribute('href')?.includes('/details/duplicate'))).toEqual([]);
	});

	it('keeps what was typed and says so when the search is refused', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValue(jsonResponse({ error: 'boom' }, 500));

		await searchByName('Ada');

		await expect.element(testPage.getByText('We could not search. What you typed is kept. Try again.')).toBeVisible();
		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Ada');
	});

	it('says there is no connection when the request never arrives', async () => {
		await searchWithNoSignal();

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
			await searchWithNoSignal();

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
});

describe('the record being paired (#2754, ADR-0040)', () => {
	it('names no one in the heading when the open record cannot be read, and still finds', async () => {
		await setup({ search: { matches: [adaMatch], moreCount: 0 } });
		await searchByName('Ada');

		await expect.element(testPage.getByRole('heading', { level: 2, name: '1 match' })).toBeVisible();
		await expect.element(testPage.getByText('Find the record that is the same person as')).not.toBeInTheDocument();
	});

	it('names the open Client, and fills the Name box with that name', async () => {
		await setup({ detail: () => jsonResponse(pairedRecord) });

		await expect.element(testPage.getByText('Find the record that is the same person as Mary Kate.')).toBeVisible();
		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Mary Kate');
	});

	it('searches again for the survivor when the open record was joined to another', async () => {
		await setup({ detail: () => jsonResponse({ id: pairedId, standing: 'merged', mergedInto: 'client-9' }) });

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/clients/search?for=client-9`, { replace: true }));
	});

	it('keeps what the reader types over that name out of the address', async () => {
		await setup({ detail: () => jsonResponse(pairedRecord) });

		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Mary Kate');
		await testPage.getByLabelText('Name').fill('Mary');
		await expect.element(testPage.getByLabelText('Name')).toHaveValue('Mary');
		expect(location.href).not.toContain('Mary');
		expect(pageState.url.href).not.toContain('Mary');
	});

	it("goes Back to the open Client's record", async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Back' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/${pairedId}#details`);
	});
});
