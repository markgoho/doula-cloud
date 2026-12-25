import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { page as testPage, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { SvelteURL } from 'svelte/reactivity';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './ScheduleScreen.svelte';
import { practiceSession, toPageState } from '../../../routeFixture.js';
import { data, fixture, schedulePage } from './page.fixture.js';
import type { SchedulePageData } from './+page.js';
import { defined } from '#testing/defined.js';
import { pageState } from '#testing/routePage.js';
import { jsonResponse } from '#lib/testResponse.js';
import { FORMER_COLLEAGUE } from '#lib/personName.js';
import { goto, invalidate } from '$app/navigation';
import { forgetHeldReads } from '#lib/heldReadStore.svelte.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// jscpd:ignore-start -- the route spec header every route spec repeats over its own fixture
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidate: vi.fn(), beforeNavigate: vi.fn(), afterNavigate: vi.fn() }));
const loadVisitRequests = vi.hoisted(() => vi.fn());
vi.mock('#lib/staffVisitRequest.js', async (original) => ({ ...(await original<typeof import('#lib/staffVisitRequest.js')>()), loadVisitRequests }));
// jscpd:ignore-end

const { practiceId } = fixture.params;
const schedulePath = `/practices/${practiceId}/schedule`;
const anneToday = defined(schedulePage.items[1]);
const urlVisit = defined(schedulePage.items[2]);
const dara = defined(schedulePage.items[3]);
const millie = defined(schedulePage.items[4]);

const setAddress = (query: string) => {
	pageState.url = new SvelteURL(`https://example.test${schedulePath}${query}`);
};

beforeEach(async () => {
	await testPage.viewport(1440, 900);
	vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
	vi.setSystemTime(new Date('2026-12-16T13:00:00Z'));
	apiFetchWithSession.mockReset();
	loadVisitRequests.mockReset();
	loadVisitRequests.mockResolvedValue([]);
	vi.mocked(goto).mockReset();
	vi.mocked(invalidate).mockReset();
	forgetHeldReads();
	Object.assign(pageState, toPageState(fixture));
});

afterEach(() => {
	vi.useRealTimers();
});

function setup(properties?: { data?: SchedulePageData; isReading?: boolean; hasReadFailed?: boolean; onRetry?: () => Promise<void> } | undefined) {
	return render(Page, properties ?? { data });
}

const withVisits = (items: SchedulePageData['page']['items'], extra: Partial<SchedulePageData['page']> = {}): SchedulePageData => ({
	...data,
	page: { items, hasMore: false, ...extra }
});

const january = (day: number) => ({ ...millie, scheduledAt: `2027-01-${day}T15:00:00Z` });

const weekRead = (start: string, items: SchedulePageData['page']['items'] = schedulePage.items): SchedulePageData => ({
	...withVisits(items),
	view: { ...data.view, mode: 'week', week: start },
	filters: { ...data.filters, range: start, from: start, to: start.slice(0, 8) + String(Number(start.slice(8)) + 6) }
});

const manyVisits = (count: number) =>
	Array.from({ length: count }, (_, index) => ({
		...anneToday,
		visitId: `bulk-${index}`,
		engagementId: `bulk-eng-${index}`,
		clientName: `Client ${String.fromCodePoint(65 + index)}`,
		scheduledAt: `2026-12-${String(20 + (index % 8)).padStart(2, '0')}T15:00:00Z`
	}));

function sent(method: string) {
	const [url, init] = apiFetchWithSession.mock.calls.find(([, call]) => call?.method === method)!;
	return { url, body: sentJson(init) };
}

async function chooseQuinn() {
	await setup();
	await testPage.getByRole('button', { name: 'Add a Visit', exact: true }).click();
	await testPage.getByRole('button', { name: 'Quinn Dunmore Birth, due Jan 4' }).click();
}

describe('the month (#3510, #3682)', () => {
	it('draws the month as a table of weekdays, with today marked', async () => {
		await setup();

		await expect.element(testPage.getByRole('status')).toHaveTextContent('December 2026');
		await expect.element(testPage.getByRole('columnheader', { name: 'Sun' })).toBeVisible();
		await expect.element(testPage.getByRole('columnheader', { name: 'Sat' })).toBeVisible();
		const today = testPage.getByRole('cell', { name: /December 16/ }).first();
		await expect.element(today.getByText('16', { exact: true })).toHaveAttribute('aria-current', 'date');
	});

	it('names a Visit in its day and keeps the whole name and time for a screen reader', async () => {
		await setup();

		const visit = testPage.getByRole('button', { name: `${anneToday.clientName}, Wednesday, December 16, 9:30am` });
		await expect.element(visit).toBeVisible();
		await expect.element(visit).toHaveTextContent('Anne-Marie');
	});

	it('shows a day of more than three Visits as two and "2 more", which opens that week', async () => {
		await setup();

		await expect.element(testPage.getByRole('button', { name: /^Millie Boyd, Friday, December 18/ })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /^Tessa Moreau, Friday, December 18/ })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /^Camille Boyd, Friday, December 18/ })).not.toBeInTheDocument();
		await testPage.getByRole('button', { name: '2 more, Friday, December 18' }).click();

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?view=week`, expect.anything());
	});

	it('names the week away from this one by its Sunday when "more" opens it', async () => {
		setAddress('?month=2027-01');
		await setup({
			data: {
				...withVisits([1, 2, 3, 4].map((index) => ({ ...january(14), visitId: `jan-${index}`, engagementId: `jan-eng-${index}` }))),
				view: { ...data.view, month: '2027-01' },
				filters: { ...data.filters, range: '2027-01' }
			}
		});

		await testPage.getByRole('button', { name: '2 more, Thursday, January 14' }).click();

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?view=week&week=2027-01-10`, expect.anything());
	});

	it('shows today’s Visits above the calendar', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Today' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /^Anne-Marie Ochieng-Whitfield/ })).toHaveTextContent('9:30am, Persephone');
	});

	it('shows the next Visit when today has none', async () => {
		await setup({ data: withVisits([dara, millie]) });

		await expect.element(testPage.getByRole('heading', { name: 'Next' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /^Dara Quinn/ })).toHaveTextContent(/Thu Dec 17, 10:30am.*Needs a Doula/);
		await expect.element(testPage.getByRole('link', { name: /^Millie Boyd/ })).not.toBeInTheDocument();
	});

	it('finds the next Visit past the month when nothing is left in it', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ items: [{ ...millie, scheduledAt: '2027-02-09T15:00:00Z' }], hasMore: false }));
		await setup({ data: withVisits(schedulePage.items.slice(0, 1)) });

		await expect.element(testPage.getByRole('heading', { name: 'Next' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /^Millie Boyd/ })).toHaveTextContent(/Tue Feb 9, 2027, 10:00am/);
		expect(String(apiFetchWithSession.mock.calls[0]?.[0])).toContain('from=2026-12-16T05');
	});

	it('says nothing next when the later read fails', async () => {
		apiFetchWithSession.mockRejectedValue(new Error('down'));
		await setup({ data: withVisits(schedulePage.items.slice(0, 1)) });

		await expect.element(testPage.getByRole('heading', { name: 'Schedule' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Next' })).not.toBeInTheDocument();
	});

	it('draws a Visit that needs a Doula in the attention color on the calendar and in the week', async () => {
		await setup({ data: withVisits([dara]) });

		await expect.element(testPage.getByRole('button', { name: /^Dara Quinn, Thursday, December 17.*Needs a Doula$/ })).toBeVisible();
	});

	it('shows nothing above a month that is not this one', async () => {
		setAddress('?month=2027-01');
		await setup({ data: { ...withVisits([]), view: { ...data.view, month: '2027-01' }, filters: { ...data.filters, range: '2027-01' } } });

		await expect.element(testPage.getByRole('heading', { name: 'Today' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('heading', { name: 'Next' })).not.toBeInTheDocument();
	});
});

describe('the list', () => {
	it('lists the Visits by day, beginning with today, and keeps the earlier days one press away', async () => {
		setAddress('?view=list');
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Today' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Tomorrow' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Thursday, December 3' })).not.toBeInTheDocument();

		await testPage.getByRole('button', { name: 'Earlier this month (1)' }).click();

		await expect.element(testPage.getByRole('heading', { name: 'Thursday, December 3' })).toBeVisible();
	});

	it('opens a Visit of an earlier day from the calendar', async () => {
		await setup();

		await testPage.getByRole('button', { name: /^Anne-Marie Ochieng-Whitfield, Thursday, December 3/ }).click();

		await expect.element(testPage.getByRole('dialog')).toBeVisible();
	});

	it('draws a row as a name and a short status, with the type for one Doula’s Practice', async () => {
		setAddress('?view=list');
		pageState.data = { session: { ...practiceSession(['owner', 'doula']).session, hasMultipleDoulas: false } };
		const onlyBo = withVisits([{ ...dara, staffId: 'staff-1', isOffEngagement: false }, { ...millie, staffId: 'staff-1' }]);

		await setup({ data: { ...onlyBo, doulas: [{ value: 'staff-1', label: 'Persephone' }] } });

		await expect.element(testPage.getByRole('link', { name: /^Dara Quinn/ })).toHaveTextContent('10:30am, Postpartum');
	});

	it('draws the Doula in a row when there are several, and says a Doula removed the work', async () => {
		setAddress('?view=list');
		await setup();

		await expect.element(testPage.getByRole('link', { name: /^Dara Quinn/ })).toHaveTextContent(/10:30am.*Needs a Doula/);
		await expect.element(testPage.getByRole('link', { name: /^Millie Boyd/ })).toHaveTextContent('10:00am, Bo');
	});

	it('names a former colleague whole in a row', async () => {
		setAddress('?view=list');
		await setup({ data: withVisits([{ ...millie, staffName: FORMER_COLLEAGUE }]) });

		await expect.element(testPage.getByRole('link', { name: /^Millie Boyd/ })).toHaveTextContent('10:00am, a former colleague');
	});
});

describe('a Visit as facts', () => {
	it('opens from the calendar with the Client, the kind, when and whose, a move and its record', async () => {
		await setup();

		await testPage.getByRole('button', { name: /^Millie Boyd, Friday, December 18/ }).click();

		const dialog = testPage.getByRole('dialog', { name: 'Millie Boyd' });
		await expect.element(dialog.getByRole('heading', { name: 'Millie Boyd' })).toBeVisible();
		await expect.element(dialog.getByText('Prenatal visit')).toBeVisible();
		await expect.element(dialog.getByText('Fri Dec 18, 10:00am')).toBeVisible();
		await expect.element(dialog.getByText('Bo Ng')).toBeVisible();
		await expect.element(dialog.getByRole('button', { name: 'Move' })).toBeVisible();
		await expect
			.element(dialog.getByRole('link', { name: 'Open record' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/eng-5#visit-visit-5`);
	});

	it('says when a Visit ends, with its day when that is the next one (#3935)', async () => {
		await setup();

		await testPage.getByRole('button', { name: 'Rosalind Achterberg, Tuesday, December 22, 10:00pm to Wed 6:00am' }).click();

		await expect
			.element(testPage.getByRole('dialog', { name: 'Rosalind Achterberg' }).getByText('Tue Dec 22, 10:00pm to Wed 6:00am'))
			.toBeVisible();
	});

	it('opens from a row of the list, and closes with its own button', async () => {
		setAddress('?view=list');
		await setup();

		await testPage.getByRole('link', { name: /^Dara Quinn/ }).click();

		const dialog = testPage.getByRole('dialog', { name: 'Dara Quinn' });
		await expect.element(dialog.getByText('Tomorrow, 10:30am')).toBeVisible();
		await expect.element(dialog.getByText('Needs a Doula')).toBeVisible();
		await dialog.getByRole('button', { name: 'Close' }).click();
		await expect.element(dialog).not.toBeInTheDocument();
	});

	it('names no Doula for a Practice of one', async () => {
		setAddress('?view=list');
		pageState.data = { session: { ...practiceSession(['owner', 'doula']).session, hasMultipleDoulas: false } };
		await setup({ data: { ...withVisits([{ ...dara, staffId: 'staff-1', isOffEngagement: false }]), doulas: [{ value: 'staff-1', label: 'Persephone' }] } });

		await testPage.getByRole('link', { name: /^Dara Quinn/ }).click();

		await expect.element(testPage.getByRole('dialog').getByText('Persephone')).not.toBeInTheDocument();
	});
});

describe('paging the months', () => {
	it('turns the calendar at once and reads once the reader stops, not once for each press', async () => {
		await setup();

		await testPage.getByRole('link', { name: 'Later month' }).click();
		await testPage.getByRole('link', { name: 'Later month' }).click();

		await expect.element(testPage.getByRole('status').first()).toHaveTextContent('February 2027');
		expect(goto).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(300);
		expect(goto).toHaveBeenCalledTimes(1);
		expect(vi.mocked(goto).mock.calls[0]?.[0]).toBe(`${schedulePath}?month=2027-02`);
	});

	it('goes back past the current month, and leaves the month out of the address on arriving at it', async () => {
		setAddress('?month=2027-01');
		await setup();

		await testPage.getByRole('link', { name: 'Earlier month' }).click();
		await vi.advanceTimersByTimeAsync(300);

		expect(vi.mocked(goto).mock.calls[0]?.[0]).toBe(schedulePath);
	});

	it('offers a way back to today only away from this month, and takes it at once', async () => {
		await setup();
		await expect.element(testPage.getByRole('link', { name: 'Today' })).not.toBeInTheDocument();

		await testPage.getByRole('link', { name: 'Later month' }).click();
		await testPage.getByRole('link', { name: 'Today' }).click();

		expect(goto).toHaveBeenCalledWith(schedulePath, expect.anything());
		await vi.advanceTimersByTimeAsync(300);
		expect(goto).toHaveBeenCalledTimes(1);
	});

	it('draws the month the address names, empty until its read lands', async () => {
		setAddress('?month=2027-01');

		await setup();

		await expect.element(testPage.getByRole('status').first()).toHaveTextContent('January 2027');
		await expect.element(testPage.getByRole('button', { name: /Millie Boyd/ })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('status', { name: 'Loading your schedule' })).toBeVisible();
	});
});

describe('reading the whole month', () => {
	it('follows the cursor until the month is here, drawing what has landed', async () => {
		setAddress('?view=list');
		apiFetchWithSession.mockResolvedValue(jsonResponse({ items: [{ ...urlVisit, clientName: 'Later Page Client' }], hasMore: false }));

		await setup({ data: withVisits([anneToday], { hasMore: true, nextCursor: 'c1' }) });

		await expect.element(testPage.getByRole('link', { name: /^Later Page Client/ })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
		const [path, init] = defined(sentRequests(apiFetchWithSession)[0]);
		expect(path).toMatch(/\/visits\/list$/);
		expect(sentJson(init)).toMatchObject({ cursor: 'c1', limit: 100 });
	});

	it('says a page did not load, in its own words, and tries again', async () => {
		setAddress('?view=list');
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ message: 'No.' }, 500));
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ items: [{ ...urlVisit, clientName: 'Later Page Client' }], hasMore: false }));

		await setup({ data: withVisits([anneToday], { hasMore: true, nextCursor: 'c1' }) });

		await expect.element(testPage.getByText("More Visits didn't load.")).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		await expect.element(testPage.getByRole('link', { name: /^Later Page Client/ })).toBeVisible();
	});

	it('says the read did not load, and runs it again', async () => {
		const onRetry = vi.fn().mockResolvedValue(undefined);
		await setup({ data: undefined, hasReadFailed: true, onRetry });

		await expect.element(testPage.getByText("Your schedule didn't load.")).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();

		expect(onRetry).toHaveBeenCalled();
	});

	it('holds a skeleton where the list will land while the first read runs', async () => {
		await setup({ data: undefined, isReading: true });

		await expect.element(testPage.getByRole('status', { name: 'Loading your schedule' })).toBeVisible();
		await expect.element(testPage.getByText('December 2026')).toBeVisible();
	});
});

function asEmployedDoula() {
	pageState.data = { session: { ...practiceSession(['doula']).session, hasMultipleDoulas: true, hasOtherDoulas: true } };
}

describe('narrowing', () => {
	it('moves to the Doula chosen, keeping the month', async () => {
		setAddress('?month=2027-01');
		await setup({ data: { ...data, view: { ...data.view, month: '2027-01' }, filters: { ...data.filters, range: '2027-01' } } });

		await testPage.getByRole('combobox', { name: 'Doula' }).selectOptions('staff-2');

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?month=2027-01&doula=staff-2`, expect.anything());
	});

	it('offers a Doula who is no Owner a Doula select of "Any Doula" and "You" and nobody else', async () => {
		asEmployedDoula();

		await setup();

		await expect.element(testPage.getByRole('combobox', { name: 'Doula' }).getByRole('option')).toHaveLength(2);
	});

	it('offers no Doula select to a contractor Doula', async () => {
		pageState.data = { session: { ...practiceSession(['doula']).session, isContractor: true, hasMultipleDoulas: true } };

		await setup();

		await expect.element(testPage.getByRole('combobox', { name: 'Doula' })).not.toBeInTheDocument();
	});

	it('offers the Type select where the month holds more than one, and narrows by it', async () => {
		await setup();

		await testPage.getByRole('combobox', { name: 'Type' }).selectOptions('birth');

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?type=birth`, expect.anything());
	});

	it('leaves the Type select out where every Visit is of one kind', async () => {
		await setup({ data: withVisits([anneToday, millie]) });

		await expect.element(testPage.getByRole('combobox', { name: 'Type' })).not.toBeInTheDocument();
	});

	it('narrows to the reader through "You" in the Doula select, and back through "Any Doula"', async () => {
		asEmployedDoula();
		await setup();

		const doula = testPage.getByRole('combobox', { name: 'Doula' });
		await expect.element(doula.getByRole('option')).toHaveLength(2);
		await doula.selectOptions('staff-1');

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?mine=true`, expect.anything());
		await expect.element(testPage.getByRole('checkbox', { name: 'Mine' })).not.toBeInTheDocument();
	});

	it('shows "You" as chosen where the address says mine=true, which an old link still does', async () => {
		asEmployedDoula();
		setAddress('?mine=true');
		await setup();

		await expect.element(testPage.getByRole('combobox', { name: 'Doula' })).toHaveDisplayValue('You');
		await testPage.getByRole('combobox', { name: 'Doula' }).selectOptions('');
		expect(goto).toHaveBeenCalledWith(schedulePath, expect.anything());
	});

	it('offers the Visits that need a Doula only where there are some, or the filter is on', async () => {
		await setup();
		await expect.element(testPage.getByRole('checkbox', { name: 'Needs a Doula' })).not.toBeInTheDocument();
	});

	it('toggles the Visits that need a Doula', async () => {
		await setup({ data: withVisits(schedulePage.items, { offEngagementCount: 2 }) });

		await testPage.getByRole('checkbox', { name: 'Needs a Doula' }).click();

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?needsDoula=true`, expect.anything());
	});

	it('keeps the filter on while it is on, and says an empty month matches nothing, with a way back', async () => {
		setAddress('?needsDoula=true');
		await setup({
			data: { ...withVisits([]), view: { ...data.view, needsDoula: true } }
		});

		await expect.element(testPage.getByRole('checkbox', { name: 'Needs a Doula' })).toHaveAttribute('aria-checked', 'true');
		await expect.element(testPage.getByRole('paragraph').getByText('No Visits match')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Show all Visits' }))
			.toHaveAttribute('href', schedulePath);
	});

	it('says an empty month is empty', async () => {
		setAddress('?view=list');
		await setup({ data: withVisits([]) });

		await expect.element(testPage.getByText('No Visits in December')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Add a Visit', exact: true }).elements()).toHaveLength(2);

		await testPage.getByRole('button', { name: 'Add a Visit', exact: true }).last().click();

		await expect.element(testPage.getByRole('dialog', { name: 'Add a Visit' })).toBeVisible();
	});

	it('leaves the search out of a short month', async () => {
		await setup({ data: withVisits([anneToday, urlVisit]) });
		await expect.element(testPage.getByRole('searchbox', { name: 'Find a Visit by Client' })).not.toBeInTheDocument();
	});

	it('finds a Client by name among a long month', async () => {
		setAddress('?view=list');
		await setup({ data: withVisits(manyVisits(12)) });

		await testPage.getByRole('searchbox', { name: 'Find a Visit by Client' }).fill('client c');

		await expect.element(testPage.getByRole('link', { name: /^Client C/ })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /^Client D/ })).not.toBeInTheDocument();
		expect(goto).not.toHaveBeenCalled();
	});

	it('says nothing matches a name that finds nobody', async () => {
		await setup({ data: withVisits(manyVisits(12)) });

		await testPage.getByRole('searchbox', { name: 'Find a Visit by Client' }).fill('zzz');

		await expect.element(testPage.getByRole('paragraph').getByText('No Visits match')).toBeVisible();
	});

	it('announces what a search found, and brings the month back when cleared', async () => {
		setAddress('?view=list');
		await setup({ data: withVisits(manyVisits(12)) });
		const box = testPage.getByRole('searchbox', { name: 'Find a Visit by Client' });

		await box.fill('zzz');
		await vi.advanceTimersByTimeAsync(250);
		await expect.element(testPage.getByRole('status').getByText('No Visits match')).toBeInTheDocument();
		await testPage.getByRole('button', { name: 'Clear search' }).last().click();

		await expect.element(box).toHaveValue('');
		await expect.element(testPage.getByRole('status').getByText('12 Visits')).toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: /^Client D/ })).toBeVisible();
	});
});

describe('a longer month and the days it holds', () => {
	it('shows the count of a day past three on its day and the dots for fewer, in a narrow calendar', async () => {
		setAddress('?view=month');
		await testPage.viewport(390, 900);
		await setup();

		await expect.element(testPage.getByRole('button', { name: 'Friday, December 18, 4 Visits' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Thursday, December 17, 1 Visit' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Friday, December 18, 4 Visits' }).click();

		await expect.element(testPage.getByRole('heading', { name: 'Friday, December 18' })).toBeVisible();
	});

	it('refreshes today when the page comes back to the front', async () => {
		setAddress('?view=list');
		await setup();
		vi.setSystemTime(new Date('2026-12-17T13:00:00Z'));

		document.dispatchEvent(new Event('visibilitychange'));

		await expect.element(testPage.getByRole('heading', { name: 'Today' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Tomorrow' })).toBeVisible();
	});
});

describe('adding a Visit from the Schedule (#3631)', () => {
	const clients = {
		items: [
			{
				clientId: 'c1',
				name: 'Quinn Dunmore',
				email: '',
				hasWork: true,
				careGroup: 'onCall',
				openEngagements: [{ engagementId: 'eng-q', kind: 'birth', engagementStatus: 'active', dueDate: '2027-01-04' }]
			},
			{
				clientId: 'c2',
				name: 'Alma Sutherland',
				email: '',
				hasWork: true,
				careGroup: 'ongoing',
				openEngagements: [
					{ engagementId: 'eng-a1', kind: 'birth', engagementStatus: 'active', dueDate: '2026-12-30' },
					{ engagementId: 'eng-a2', kind: 'postpartum', engagementStatus: 'intake' }
				]
			},
			{ clientId: 'c3', name: 'Joanna Ferreira', email: '', hasWork: true, careGroup: 'notYet', pendingRequestKinds: ['birth'] }
		],
		hasMore: false
	};
	const assignees = {
		items: [
			{ staffId: 'staff-1', name: 'Persephone Vandermeulen-Achterberg, CD(DONA)', employmentType: 'employee', nameable: true },
			{ staffId: 'staff-2', name: 'Bo Ng', employmentType: 'employee', nameable: true }
		]
	};

	function respond(soloAssignees = assignees) {
		apiFetchWithSession.mockImplementation(async (url: string, init?: RequestInit) => {
			if (url.endsWith('/clients?live=true') || url.endsWith('/clients/list')) return jsonResponse(clients);
			if (url.endsWith('/visit-assignees')) return jsonResponse(soloAssignees);
			if (url.endsWith('/visits') && init?.method === 'POST') return jsonResponse({ visitId: 'v-new', staffId: 'staff-2', notifiedStaffIds: [], clientEmailed: true }, 201);
			if (url.endsWith('/schedule') && init?.method === 'PATCH') return jsonResponse({ visitId: 'visit-5' });
			return jsonResponse({ message: 'not here' }, 404);
		});
	}


	it('sits beside the heading and offers each piece of care under way, a birth and a postpartum told apart', async () => {
		respond();
		await setup();

		await testPage.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		const drawer = testPage.getByRole('dialog', { name: 'Add a Visit' });
		await expect.element(drawer.getByRole('button', { name: 'Quinn Dunmore Birth, due Jan 4' })).toBeVisible();
		await expect.element(drawer.getByRole('button', { name: 'Alma Sutherland Birth, due Dec 30' })).toBeVisible();
		await expect.element(drawer.getByRole('button', { name: 'Alma Sutherland Postpartum' })).toBeVisible();
		await expect.element(drawer.getByText('Joanna Ferreira')).not.toBeInTheDocument();
		await expect.element(drawer.getByRole('searchbox', { name: 'Find a Client by name' })).not.toBeInTheDocument();
	});

	it('asks for the day and the time before anything is sent', async () => {
		respond();
		await chooseQuinn();

		await testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await expect.element(testPage.getByRole('link', { name: 'Enter the day of the Visit' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Enter the time of the Visit' })).toBeVisible();
		expect(apiFetchWithSession.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
	});

	it("saves with the Engagement's own write, for the Doula chosen, in the Practice's zone, and moves to its month", async () => {
		respond();
		await chooseQuinn();

		await testPage.getByLabelText('Day', { exact: true }).fill('2027-01-12');
		await testPage.getByLabelText('Time', { exact: true }).fill('14:30');
		const dialog = testPage.getByRole('dialog', { name: 'Add a Visit' });
		await dialog.getByRole('button', { name: 'Choose a Doula' }).click();
		await dialog.getByRole('list', { name: 'Doulas' }).getByRole('button').nth(1).click();
		await testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		expect(sent('POST')).toEqual({ url: `/api/practices/${practiceId}/engagements/eng-q/visits`, body: { scheduledAt: '2027-01-12T19:30:00.000Z', staffId: 'staff-2' } });
		expect(vi.mocked(goto).mock.calls[0]?.[0]).toBe(`${schedulePath}?month=2027-01`);
		await expect.element(testPage.getByRole('dialog', { name: 'Add a Visit' })).not.toBeInTheDocument();
	});

	it('asks a Practice of one Doula nobody, and reads this month again for a Visit in it', async () => {
		respond({ items: assignees.items.slice(0, 1) });
		await setup();

		await testPage.getByRole('button', { name: 'Add a Visit, Thursday, December 24' }).click();
		const drawer = testPage.getByRole('dialog', { name: 'Add a Visit' });
		await expect.element(drawer.getByText('Thursday, December 24')).toBeVisible();
		await drawer.getByRole('button', { name: 'Alma Sutherland Postpartum' }).click();

		await expect.element(testPage.getByLabelText('Time', { exact: true })).toHaveFocus();
		await expect.element(testPage.getByLabelText('Day', { exact: true })).toHaveValue('2026-12-24');
		await expect.element(testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: /Doula$/ })).not.toBeInTheDocument();
		await testPage.getByLabelText('Time', { exact: true }).fill('09:00');
		await testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await vi.waitFor(() => expect(invalidate).toHaveBeenCalled());
		expect(sent('POST').body).toEqual({ scheduledAt: '2026-12-24T14:00:00.000Z', staffId: 'staff-1' });
		await expect.element(testPage.getByRole('status').getByText('Visit added, Client emailed')).toBeVisible();
	});

	it('stops looking for the saved Visit once the read after the save leaves it out', async () => {
		respond({ items: assignees.items.slice(0, 1) });
		const { rerender } = await setup();
		await testPage.getByRole('button', { name: 'Add a Visit, Thursday, December 24' }).click();
		await testPage.getByRole('button', { name: 'Alma Sutherland Postpartum' }).click();
		await testPage.getByLabelText('Day', { exact: true }).fill('2026-12-18');
await testPage.getByLabelText('Time', { exact: true }).fill('09:00');
		await testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: 'Add a Visit', exact: true }).click();
		await vi.waitFor(() => expect(invalidate).toHaveBeenCalled());
		await rerender({ data: { ...data } });
		const elsewhere = testPage.getByRole('button', { name: 'Add a Visit', exact: true });
		(elsewhere.element() as HTMLElement).focus();

		await rerender({ data: withVisits(data.page.items.slice(0, -1), { offEngagementCount: 1 }) });
		await rerender({ data: { ...withVisits(data.page.items.slice(1)), filters: { ...data.filters, to: '2026-12-30' } } });

		await expect.element(elsewhere).toHaveFocus();
	});

	it('lets a Doula who names nobody add her own Visit, sending no one', async () => {
		pageState.data = { session: { ...practiceSession(['doula']).session } };
		respond();
		await chooseQuinn();
		await expect.element(testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: /Doula$/ })).not.toBeInTheDocument();
		await testPage.getByLabelText('Day', { exact: true }).fill('2026-12-21');
		await testPage.getByLabelText('Time', { exact: true }).fill('10:00');
		await testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await vi.waitFor(() => expect(invalidate).toHaveBeenCalled());
		expect(sent('POST').body).toEqual({ scheduledAt: '2026-12-21T15:00:00.000Z' });
		expect(apiFetchWithSession.mock.calls.some(([url]) => String(url).endsWith('/visit-assignees'))).toBe(false);
	});

	it('goes back to whose care from the chosen one', async () => {
		respond();
		await chooseQuinn();

		await testPage.getByRole('button', { name: 'Change whose care' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Quinn Dunmore Birth, due Jan 4' })).toHaveFocus();
	});

	it('finds a Client by name past ten pieces of care', async () => {
		const many = Array.from({ length: 11 }, (_, index) => ({
			...clients.items[0],
			clientId: `m${index}`,
			name: `Client ${String.fromCodePoint(65 + index)}`,
			openEngagements: [{ engagementId: `eng-m${index}`, kind: 'birth', engagementStatus: 'active' }]
		}));
		apiFetchWithSession.mockImplementation(async (url: string, init?: RequestInit) =>
			jsonResponse(init?.method === 'POST' ? { items: [many[2]], hasMore: false } : { items: many, hasMore: false })
		);
		await setup();
		await testPage.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await testPage.getByRole('searchbox', { name: 'Find a Client by name' }).fill('client c');
		await vi.advanceTimersByTimeAsync(250);

		await expect.element(testPage.getByRole('button', { name: 'Client C Birth' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Client D Birth' })).not.toBeInTheDocument();
		expect(sent('POST').body).toMatchObject({ name: 'client c' });
	});

	it('offers no erased Client, and says nobody matches a search that finds only one', async () => {
		const erased = { ...clients.items[0], clientId: 'erased', name: 'Erased Client', standing: 'erased', openEngagements: [{ engagementId: 'eng-erased', kind: 'birth', engagementStatus: 'active' }] };
		const many = Array.from({ length: 11 }, (_, index) => ({
			...clients.items[0],
			clientId: `m${index}`,
			openEngagements: [{ engagementId: `eng-m${index}`, kind: 'birth', engagementStatus: 'active' }]
		}));
		apiFetchWithSession.mockImplementation(async (url: string, init?: RequestInit) => {
			const isLive = init?.method === 'POST' ? (JSON.parse(init.body as string) as { live: boolean }).live : url.endsWith('?live=true');
			const live = init?.method === 'POST' ? [] : many;
			return jsonResponse({ items: isLive ? live : [erased, ...live], hasMore: false });
		});
		await setup();
		await testPage.getByRole('button', { name: 'Add a Visit', exact: true }).click();
		const drawer = testPage.getByRole('dialog', { name: 'Add a Visit' });
		await expect.element(drawer.getByRole('button', { name: 'Quinn Dunmore Birth' }).first()).toBeVisible();
		expect(drawer.getByText('Erased Client').elements()).toHaveLength(0);

		await drawer.getByRole('searchbox', { name: 'Find a Client by name' }).fill('erased');
		await vi.advanceTimersByTimeAsync(250);

		await expect.element(drawer.getByRole('paragraph').getByText('No Clients in care match')).toBeVisible();
	});

	it('says the Clients did not load, and reads them again', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ message: 'No.' }, 500));
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(clients));
		await setup();
		await testPage.getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await expect.element(testPage.getByText("Your Clients didn't load.")).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		await expect.element(testPage.getByRole('button', { name: 'Quinn Dunmore Birth, due Jan 4' })).toBeVisible();
	});

	it('adds on a day of Visits pressed in a narrow calendar, from beside its heading', async () => {
		respond();
		setAddress('?view=month');
		await testPage.viewport(390, 900);
		await setup();

		await testPage.getByRole('button', { name: 'Friday, December 18, 4 Visits' }).click();
		await testPage.getByRole('button', { name: 'Add a Visit, Friday, December 18' }).click();

		await expect.element(testPage.getByRole('dialog', { name: 'Add a Visit' }).getByText('Friday, December 18')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add a Visit, Thursday, December 17' })).not.toBeInTheDocument();
	});

	it('moves through the days with the arrow keys, one tab stop for the month', async () => {
		await setup();

		const today = testPage.getByRole('button', { name: 'Add a Visit, Wednesday, December 16' });
		await expect.element(today).toHaveAttribute('tabindex', '0');
		await expect.element(testPage.getByRole('button', { name: 'Add a Visit, Thursday, December 17' })).toHaveAttribute('tabindex', '-1');
		(today.element() as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}{ArrowDown}');

		await expect.element(testPage.getByRole('button', { name: 'Add a Visit, Thursday, December 24' })).toHaveFocus();
	});

	it('moves a Visit to another time from its own step, and lands on its day', async () => {
		respond();
		await setup();
		await testPage.getByRole('button', { name: /^Millie Boyd, Friday, December 18/ }).click();

		await testPage.getByRole('dialog', { name: 'Millie Boyd' }).getByRole('button', { name: 'Move' }).click();

		const drawer = testPage.getByRole('dialog', { name: 'Move the Visit' });
		await expect.element(drawer.getByText('Millie Boyd, Fri Dec 18, 10:00am')).toBeVisible();
		await expect.element(drawer.getByLabelText('Day', { exact: true })).toHaveValue('2026-12-18');
		await expect.element(drawer.getByLabelText('Time', { exact: true })).toHaveValue('10:00');
		await drawer.getByLabelText('Time', { exact: true }).fill('16:15');
		await drawer.getByRole('button', { name: 'Move the Visit' }).click();

		await vi.waitFor(() => expect(invalidate).toHaveBeenCalled());
		expect(sent('PATCH')).toEqual({ url: `/api/practices/${practiceId}/engagements/eng-5/visits/visit-5/schedule`, body: { scheduledAt: '2026-12-18T21:15:00.000Z', was: expect.anything() as unknown } });
		await expect.element(testPage.getByRole('button', { name: /^Millie Boyd, Friday, December 18/ })).toHaveFocus();
	});

	it('returns to the Visit’s row when the move is called off', async () => {
		setAddress('?view=list');
		await setup();
		await testPage.getByRole('link', { name: /^Millie Boyd/ }).click();
		await testPage.getByRole('dialog', { name: 'Millie Boyd' }).getByRole('button', { name: 'Move' }).click();

		await testPage.getByRole('dialog', { name: 'Move the Visit' }).getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByRole('link', { name: /^Millie Boyd/ })).toHaveFocus();
	});
});

const chosen = (name: string) => testPage.getByRole('link', { name, exact: true });

describe('one calendar with three views (#3682)', () => {
	it('opens on the month where the calendar has room and on the list where it has not, with nothing in the address', async () => {
		await setup();
		await expect.element(chosen('Month')).toHaveAttribute('aria-current', 'page');
		await expect.element(testPage.getByRole('table')).toBeVisible();
	});

	it('opens on the list in a narrow calendar', async () => {
		await testPage.viewport(390, 900);

		await setup();

		await expect.element(chosen('List')).toHaveAttribute('aria-current', 'page');
		await expect.element(testPage.getByRole('table')).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('heading', { name: 'Tomorrow' })).toBeVisible();
	});

	it('keeps the view it opened on when the room changes afterward', async () => {
		await setup();
		await expect.element(chosen('Month')).toHaveAttribute('aria-current', 'page');

		await testPage.viewport(390, 900);

		await expect.element(chosen('Month')).toHaveAttribute('aria-current', 'page');
		await expect.element(testPage.getByRole('table')).toBeVisible();
	});

	it('goes to the week from this month by the week this month is in, and writes the view in the address', async () => {
		await setup();

		await chosen('Week').click();

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?view=week`, expect.anything());
		await expect.element(chosen('Week')).toHaveAttribute('href', `${schedulePath}?view=week`);
	});

	it('goes to the first week of another month, and back from a week to the month its middle is in', async () => {
		setAddress('?month=2027-01');
		await setup();
		await chosen('Week').click();
		expect(goto).toHaveBeenLastCalledWith(`${schedulePath}?view=week&week=2026-12-27`, expect.anything());
		await expect.element(chosen('List')).toHaveAttribute('href', `${schedulePath}?view=list&month=2027-01`);

	});

	it('goes from a week to the month its middle is in, and to none in the address when that is this month', async () => {
		setAddress('?view=week&week=2027-01-10');
		await setup({ data: weekRead('2027-01-10', []) });
		await expect.element(chosen('Month')).toHaveAttribute('href', `${schedulePath}?view=month&month=2027-01`);
	});

	it('goes from the week that ends the year back to this month', async () => {
		setAddress('?view=week&week=2026-12-27');
		await setup({ data: weekRead('2026-12-27', []) });
		await expect.element(chosen('Month')).toHaveAttribute('href', `${schedulePath}?view=month`);
	});

	it('keeps the month when it goes between the month and the list', async () => {
		setAddress('?view=list&month=2027-01');
		await setup();

		await chosen('Month').click();

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?view=month&month=2027-01`, expect.anything());
	});

	it('draws a week as seven days, each Visit with its time, the Client’s whole name and the Doula', async () => {
		setAddress('?view=week');
		await setup({ data: weekRead('2026-12-13') });

		await expect.element(testPage.getByRole('status').first()).toHaveTextContent('Dec 13 to Dec 19');
		await expect.element(testPage.getByRole('heading', { name: 'Sunday, December 13' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Saturday, December 19' })).toBeVisible();
		const visit = testPage.getByRole('button', { name: /^Millie Boyd, Friday, December 18/ });
		await expect.element(visit).toHaveTextContent('10:00am');
		await expect.element(visit).toHaveTextContent('Millie Boyd');
		await expect.element(visit).toHaveTextContent('Bo');
		await expect.element(testPage.getByRole('heading', { name: 'Today' })).toBeVisible();
	});

	it('names a former colleague whole in the week', async () => {
		setAddress('?view=week');
		await setup({ data: weekRead('2026-12-13', [{ ...millie, staffName: FORMER_COLLEAGUE }]) });

		await expect.element(testPage.getByRole('button', { name: /^Millie Boyd, Friday, December 18/ })).toHaveTextContent('A former colleague');
	});

	it('says the kind of Visit in a week where there is one Doula', async () => {
		setAddress('?view=week');
		pageState.data = { session: { ...practiceSession(['owner', 'doula']).session, hasMultipleDoulas: false } };
		await setup({ data: { ...weekRead('2026-12-13', [{ ...millie, staffId: 'staff-1' }]), doulas: [{ value: 'staff-1', label: 'Persephone' }] } });

		await expect.element(testPage.getByRole('button', { name: /^Millie Boyd/ })).toHaveTextContent('Prenatal');
	});

	it('says a Doula removed the work in a week', async () => {
		setAddress('?view=week');
		await setup({ data: weekRead('2026-12-13') });

		await expect.element(testPage.getByRole('button', { name: /^Dara Quinn/ })).toHaveTextContent('Needs a Doula');
	});

	it('opens a Visit from a week, and adds one on a day of it', async () => {
		setAddress('?view=week');
		await setup({ data: weekRead('2026-12-13') });

		await testPage.getByRole('button', { name: /^Millie Boyd, Friday, December 18/ }).click();
		await expect.element(testPage.getByRole('dialog', { name: 'Millie Boyd' })).toBeVisible();
		await testPage.getByRole('dialog', { name: 'Millie Boyd' }).getByRole('button', { name: 'Close' }).click();
		await testPage.getByRole('button', { name: 'Add a Visit, Saturday, December 19' }).click();

		await expect.element(testPage.getByRole('dialog', { name: 'Add a Visit' }).getByText('Saturday, December 19')).toBeVisible();
	});

	it('turns the week by seven days once the reader stops, and writes the week it lands on', async () => {
		setAddress('?view=week');
		await setup({ data: weekRead('2026-12-13') });

		await testPage.getByRole('link', { name: 'Later week' }).click();
		await expect.element(testPage.getByRole('status').first()).toHaveTextContent('Dec 20 to Dec 26');
		await vi.advanceTimersByTimeAsync(300);

		expect(vi.mocked(goto).mock.calls[0]?.[0]).toBe(`${schedulePath}?view=week&week=2026-12-20`);
	});

	it('leaves the week out of the address on coming back to this one', async () => {
		setAddress('?view=week&week=2026-12-20');
		await setup({ data: { ...data, view: { ...data.view, mode: 'week', week: '2026-12-20' }, filters: { ...data.filters, range: '2026-12-20', from: '2026-12-20', to: '2026-12-26' } } });

		await testPage.getByRole('link', { name: 'Today' }).click();

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?view=week`, expect.anything());
	});

	it('reads a week that crosses two months as one week, in its own days', async () => {
		setAddress('?view=week&week=2026-12-27');
		const crossing = [{ ...millie, scheduledAt: '2026-12-31T15:00:00Z' }, { ...millie, visitId: 'new-year', engagementId: 'eng-ny', scheduledAt: '2027-01-02T15:00:00Z' }];
		await setup({
			data: {
				...withVisits(crossing),
				view: { ...data.view, mode: 'week', week: '2026-12-27' },
				filters: { ...data.filters, range: '2026-12-27', from: '2026-12-27', to: '2027-01-02' }
			}
		});

		await expect.element(testPage.getByRole('status').first()).toHaveTextContent('Dec 27 to Jan 2');
		await expect.element(testPage.getByRole('button', { name: /^Millie Boyd, Thursday, December 31/ })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /^Millie Boyd, Saturday, January 2/ })).toBeVisible();
	});

	it('draws neither Add buttons nor plus signs for a reader who cannot add a Visit', async () => {
		pageState.data = { session: { ...practiceSession([]).session, hasMultipleDoulas: true } };
		setAddress('?view=week');
		await setup({ data: weekRead('2026-12-13') });

		await expect.element(testPage.getByRole('button', { name: /^Add a Visit/ })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('button', { name: /^Millie Boyd/ })).toBeVisible();
	});

	it('draws the days of a month for a reader who cannot add a Visit, picked in a narrow calendar', async () => {
		pageState.data = { session: { ...practiceSession([]).session, hasMultipleDoulas: true } };
		setAddress('?view=month');
		await testPage.viewport(390, 900);
		await setup();

		await testPage.getByRole('button', { name: 'Friday, December 18, 4 Visits' }).click();

		await expect.element(testPage.getByRole('heading', { name: 'Friday, December 18' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /^Add a Visit/ })).not.toBeInTheDocument();
	});
});

describe('a narrow month (#3682)', () => {
	it('starts on today, under the calendar, and says it once', async () => {
		setAddress('?view=month');
		await testPage.viewport(390, 900);

		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Today' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Wednesday, December 16, 2 Visits' })).toHaveAttribute('aria-pressed', 'true');
	});

	it('picks a day with no Visits, and offers to add there', async () => {
		setAddress('?view=month');
		await testPage.viewport(390, 900);
		await setup();

		await testPage.getByRole('button', { name: 'Saturday, December 19', exact: true }).click();

		await expect.element(testPage.getByRole('heading', { name: 'Saturday, December 19' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add a Visit, Saturday, December 19' })).toBeVisible();
	});

	it('lets go of the day picked when the month turns', async () => {
		setAddress('?view=month');
		await testPage.viewport(390, 900);
		await setup();
		await testPage.getByRole('button', { name: 'Friday, December 18, 4 Visits' }).click();

		await testPage.getByRole('link', { name: 'Later month' }).click();

		await expect.element(testPage.getByRole('heading', { name: 'Friday, December 18' })).not.toBeInTheDocument();
	});
});

function respondWith(url: string, init?: RequestInit) {
	if (url.endsWith('/schedule') && init?.method === 'PATCH') return jsonResponse({ visitId: 'visit-1' });
	return jsonResponse({ message: 'not here' }, 404);
}

describe('landing a Visit in the view it is in', () => {
	it('moves an earlier Visit and opens the earlier days to show it', async () => {
		setAddress('?view=list');
		apiFetchWithSession.mockImplementation(async (url: string, init?: RequestInit) => respondWith(url, init));
		await setup();
		await testPage.getByRole('button', { name: 'Earlier this month (1)' }).click();
		await testPage.getByRole('link', { name: /^Anne-Marie Ochieng-Whitfield/ }).first().click();
		await testPage.getByRole('dialog').getByRole('button', { name: 'Move' }).click();

		const drawer = testPage.getByRole('dialog', { name: 'Move the Visit' });
		await drawer.getByLabelText('Time', { exact: true }).fill('16:00');
		await drawer.getByRole('button', { name: 'Move the Visit' }).click();

		await vi.waitFor(() => expect(invalidate).toHaveBeenCalled());
		await expect.element(testPage.getByRole('link', { name: /^Anne-Marie Ochieng-Whitfield/ }).first()).toHaveFocus();
	});

	it('moves a Visit in a week, to the week it is in', async () => {
		setAddress('?view=week');
		apiFetchWithSession.mockImplementation(async (url: string, init?: RequestInit) => respondWith(url, init));
		await setup({ data: weekRead('2026-12-13') });
		await testPage.getByRole('button', { name: /^Millie Boyd, Friday, December 18/ }).click();
		await testPage.getByRole('dialog', { name: 'Millie Boyd' }).getByRole('button', { name: 'Move' }).click();
		const drawer = testPage.getByRole('dialog', { name: 'Move the Visit' });
		await drawer.getByLabelText('Day', { exact: true }).fill('2027-01-12');

		await drawer.getByRole('button', { name: 'Move the Visit' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalled());
		expect(vi.mocked(goto).mock.calls[0]?.[0]).toBe(`${schedulePath}?view=week&week=2027-01-10`);
	});
});
