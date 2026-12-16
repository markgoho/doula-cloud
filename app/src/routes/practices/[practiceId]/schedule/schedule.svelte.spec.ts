import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { SvelteURL } from 'svelte/reactivity';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './ScheduleScreen.svelte';
import { practiceSession, toPageState } from '../../../routeFixture.js';
import { data, fixture, schedulePage } from './page.fixture.js';
import type { SchedulePageData } from './+page.js';
import { pageState } from '#testing/routePage.js';
import { jsonResponse } from '#lib/testResponse.js';
import { goto } from '$app/navigation';

// jscpd:ignore-start -- the route spec header every route spec repeats over its own fixture
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), beforeNavigate: vi.fn(), afterNavigate: vi.fn() }));
// jscpd:ignore-end

const { practiceId } = fixture.params;
const schedulePath = `/practices/${practiceId}/schedule`;
const [anneToday, urlVisit, dara, millie] = schedulePage.items.slice(1);

const setAddress = (query: string) => {
	pageState.url = new SvelteURL(`https://example.test${schedulePath}${query}`);
};

beforeEach(async () => {
	await testPage.viewport(1440, 900);
	vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
	vi.setSystemTime(new Date('2026-12-16T13:00:00Z'));
	apiFetchWithSession.mockReset();
	vi.mocked(goto).mockReset();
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

const manyVisits = (count: number) =>
	Array.from({ length: count }, (_, index) => ({
		...anneToday!,
		visitId: `bulk-${index}`,
		engagementId: `bulk-eng-${index}`,
		clientName: `Client ${String.fromCodePoint(65 + index)}`,
		scheduledAt: `2026-12-${String(20 + (index % 8)).padStart(2, '0')}T15:00:00Z`
	}));

describe('the month beside the list (#3510)', () => {
	it('draws the month as a table of weekdays, with today marked', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'December 2026' })).toBeVisible();
		await expect.element(testPage.getByRole('columnheader', { name: 'Sun' })).toBeVisible();
		await expect.element(testPage.getByRole('columnheader', { name: 'Sat' })).toBeVisible();
		const today = testPage.getByRole('cell', { name: /^16 / }).first();
		await expect.element(today.getByText('16')).toHaveAttribute('aria-current', 'date');
	});

	it('names a Visit in its day and keeps the whole name and time for a screen reader', async () => {
		await setup();

		const visit = testPage.getByRole('button', { name: `${anneToday!.clientName}, Wednesday, December 16, 9:30am` });
		await expect.element(visit).toBeVisible();
		await expect.element(visit).toHaveTextContent('Anne-Marie');
	});

	it('shows a day of more than two Visits as one name and "3 more", which moves the list to that day', async () => {
		await setup();

		await expect.element(testPage.getByRole('button', { name: /^Millie Boyd, Friday, December 18/ })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /^Tessa Moreau, Friday, December 18/ })).not.toBeInTheDocument();
		await testPage.getByRole('button', { name: '3 more' }).click();

		await expect.element(testPage.getByRole('heading', { name: 'Friday, December 18' })).toHaveFocus();
	});

	it('lists the Visits by day, beginning with today, and keeps the earlier days one press away', async () => {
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
		pageState.data = { session: { ...practiceSession(['owner', 'doula']).session, hasMultipleDoulas: false } };
		const onlyBo = withVisits([{ ...dara!, staffId: 'staff-1', isOffEngagement: false }, { ...millie!, staffId: 'staff-1' }]);

		await setup({ data: { ...onlyBo, doulas: [{ value: 'staff-1', label: 'Persephone' }] } });

		await expect.element(testPage.getByRole('link', { name: /^Dara Quinn/ })).toHaveTextContent('10:30am, Postpartum');
	});

	it('draws the Doula in a row when there are several, and says a Doula taken off the work', async () => {
		await setup();

		await expect.element(testPage.getByRole('link', { name: /^Dara Quinn/ })).toHaveTextContent('10:30am, No longer on this work');
		await expect.element(testPage.getByRole('link', { name: /^Millie Boyd/ })).toHaveTextContent('10:00am, Bo');
	});
});

describe('a Visit as facts', () => {
	it('opens from the calendar with the Client, the kind, when and whose, and two ways on', async () => {
		await setup();

		await testPage.getByRole('button', { name: /^Millie Boyd, Friday, December 18/ }).click();

		const dialog = testPage.getByRole('dialog', { name: 'Millie Boyd' });
		await expect.element(dialog.getByRole('heading', { name: 'Millie Boyd' })).toBeVisible();
		await expect.element(dialog.getByText('Prenatal visit')).toBeVisible();
		await expect.element(dialog.getByText('Fri Dec 18, 10:00am')).toBeVisible();
		await expect.element(dialog.getByText('Bo Ng')).toBeVisible();
		await expect
			.element(dialog.getByRole('link', { name: 'Open record' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/eng-5`);
		await expect
			.element(dialog.getByRole('link', { name: 'Change the Visit' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/eng-5#visit-visit-5`);
	});

	it('opens from a row of the list, and closes with its own button', async () => {
		await setup();

		await testPage.getByRole('link', { name: /^Dara Quinn/ }).click();

		const dialog = testPage.getByRole('dialog', { name: 'Dara Quinn' });
		await expect.element(dialog.getByText('Tomorrow, 10:30am')).toBeVisible();
		await expect.element(dialog.getByText('No longer on this work')).toBeVisible();
		await dialog.getByRole('button', { name: 'Close' }).click();
		await expect.element(dialog).not.toBeInTheDocument();
	});

	it('names no Doula for a Practice of one', async () => {
		pageState.data = { session: { ...practiceSession(['owner', 'doula']).session, hasMultipleDoulas: false } };
		await setup({ data: { ...withVisits([{ ...dara!, staffId: 'staff-1', isOffEngagement: false }]), doulas: [{ value: 'staff-1', label: 'Persephone' }] } });

		await testPage.getByRole('link', { name: /^Dara Quinn/ }).click();

		await expect.element(testPage.getByRole('dialog').getByText('Persephone')).not.toBeInTheDocument();
	});
});

describe('paging the months', () => {
	it('turns the calendar at once and reads once the reader stops, not once for each press', async () => {
		await setup();

		await testPage.getByRole('button', { name: 'Later month' }).click();
		await testPage.getByRole('button', { name: 'Later month' }).click();

		await expect.element(testPage.getByRole('heading', { name: 'February 2027' })).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(300);
		expect(goto).toHaveBeenCalledTimes(1);
		expect(vi.mocked(goto).mock.calls[0]![0]).toBe(`${schedulePath}?month=2027-02`);
	});

	it('goes back past the current month, and leaves the month out of the address on arriving at it', async () => {
		setAddress('?month=2027-01');
		await setup();

		await testPage.getByRole('button', { name: 'Earlier month' }).click();
		await vi.advanceTimersByTimeAsync(300);

		expect(vi.mocked(goto).mock.calls[0]![0]).toBe(schedulePath);
	});

	it('offers a way back to today only away from this month, and takes it at once', async () => {
		await setup();
		await expect.element(testPage.getByRole('button', { name: 'Today' })).not.toBeInTheDocument();

		await testPage.getByRole('button', { name: 'Later month' }).click();
		await testPage.getByRole('button', { name: 'Today' }).click();

		expect(goto).toHaveBeenCalledWith(schedulePath, expect.anything());
		await vi.advanceTimersByTimeAsync(300);
		expect(goto).toHaveBeenCalledTimes(1);
	});

	it('draws the month the address names, empty until its read lands', async () => {
		setAddress('?month=2027-01');

		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'January 2027' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /Millie Boyd/ })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('status', { name: 'Loading your schedule' })).toBeVisible();
	});
});

describe('reading the whole month', () => {
	it('follows the cursor until the month is here, drawing what has landed', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ items: [{ ...urlVisit!, clientName: 'Later Page Client' }], hasMore: false }));

		await setup({ data: withVisits([anneToday!], { hasMore: true, nextCursor: 'c1' }) });

		await expect.element(testPage.getByRole('link', { name: /^Later Page Client/ })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
		expect(apiFetchWithSession.mock.calls[0]![0]).toContain('cursor=c1');
		expect(apiFetchWithSession.mock.calls[0]![0]).toContain('limit=100');
	});

	it('says a page did not load, in its own words, and tries again', async () => {
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ message: 'No.' }, 500));
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ items: [{ ...urlVisit!, clientName: 'Later Page Client' }], hasMore: false }));

		await setup({ data: withVisits([anneToday!], { hasMore: true, nextCursor: 'c1' }) });

		await expect.element(testPage.getByText('More Visits did not load.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();
		await expect.element(testPage.getByRole('link', { name: /^Later Page Client/ })).toBeVisible();
	});

	it('says the read did not load, and runs it again', async () => {
		const onRetry = vi.fn().mockResolvedValue(undefined);
		await setup({ data: undefined, hasReadFailed: true, onRetry });

		await expect.element(testPage.getByText('Your schedule did not load.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Try again' }).click();

		expect(onRetry).toHaveBeenCalled();
	});

	it('holds a skeleton where the list will land while the first read runs', async () => {
		await setup({ data: undefined, isReading: true });

		await expect.element(testPage.getByRole('status', { name: 'Loading your schedule' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'December 2026' })).toBeVisible();
	});
});

describe('narrowing', () => {
	it('moves to the Doula chosen, keeping the month', async () => {
		setAddress('?month=2027-01');
		await setup({ data: { ...data, view: { ...data.view, month: '2027-01' }, filters: { ...data.filters, month: '2027-01' } } });

		await testPage.getByRole('combobox', { name: 'Doula' }).selectOptions('staff-1');

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?month=2027-01&doula=staff-1`, expect.anything());
	});

	it('offers a Doula select only to an Owner or Admin who has a choice', async () => {
		pageState.data = { session: { ...practiceSession(['doula']).session, hasMultipleDoulas: true } };

		await setup();

		await expect.element(testPage.getByRole('combobox', { name: 'Doula' })).not.toBeInTheDocument();
	});

	it('offers the Type select where the month holds more than one, and narrows by it', async () => {
		await setup();

		await testPage.getByRole('combobox', { name: 'Type' }).selectOptions('birth');

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?type=birth`, expect.anything());
	});

	it('leaves the Type select out where every Visit is of one kind', async () => {
		await setup({ data: withVisits([anneToday!, millie!]) });

		await expect.element(testPage.getByRole('combobox', { name: 'Type' })).not.toBeInTheDocument();
	});

	it('toggles "Mine" and keeps the address a link', async () => {
		await setup();

		const mine = testPage.getByRole('link', { name: 'Mine' });
		await expect.element(mine).toHaveAttribute('href', `${schedulePath}?mine=true`);
		await mine.click();

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?mine=true`, expect.anything());
	});

	it('offers the Visits that need a Doula only where there are some, or the filter is on', async () => {
		await setup();
		await expect.element(testPage.getByRole('link', { name: 'Needs a Doula' })).not.toBeInTheDocument();
	});

	it('toggles the Visits that need a Doula', async () => {
		await setup({ data: withVisits(schedulePage.items, { offEngagementCount: 2 }) });

		await testPage.getByRole('link', { name: 'Needs a Doula' }).click();

		expect(goto).toHaveBeenCalledWith(`${schedulePath}?needsDoula=true`, expect.anything());
	});

	it('keeps the filter on while it is on, and says an empty month matches nothing, with a way back', async () => {
		setAddress('?needsDoula=true');
		await setup({
			data: { ...withVisits([]), view: { ...data.view, needsDoula: true } }
		});

		await expect.element(testPage.getByRole('link', { name: 'Needs a Doula' })).toHaveAttribute('aria-current', 'true');
		await expect.element(testPage.getByText('No Visits match')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Show every Visit' }))
			.toHaveAttribute('href', schedulePath);
	});

	it('says an empty month is empty', async () => {
		await setup({ data: withVisits([]) });

		await expect.element(testPage.getByText('No Visits in December')).toBeVisible();
	});

	it('leaves the search out of a short month', async () => {
		await setup({ data: withVisits([anneToday!, urlVisit!]) });
		await expect.element(testPage.getByRole('searchbox', { name: 'Client' })).not.toBeInTheDocument();
	});

	it('finds a Client by name among a long month', async () => {
		await setup({ data: withVisits(manyVisits(12)) });

		await testPage.getByRole('searchbox', { name: 'Client' }).fill('client c');

		await expect.element(testPage.getByRole('link', { name: /^Client C/ })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /^Client D/ })).not.toBeInTheDocument();
		expect(goto).not.toHaveBeenCalled();
	});

	it('says nothing matches a name that finds nobody', async () => {
		await setup({ data: withVisits(manyVisits(12)) });

		await testPage.getByRole('searchbox', { name: 'Client' }).fill('zzz');

		await expect.element(testPage.getByText('No Visits match')).toBeVisible();
	});
});

describe('a longer month and the days it holds', () => {
	it('shows the count of a day past three on its day and the dots for fewer, in a narrow calendar', async () => {
		await testPage.viewport(390, 900);
		await setup();

		await expect.element(testPage.getByRole('button', { name: 'Friday, December 18, 4 Visits' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Thursday, December 17, 1 Visit' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Friday, December 18, 4 Visits' }).click();

		await expect.element(testPage.getByRole('heading', { name: 'Friday, December 18' })).toHaveFocus();
	});

	it('refreshes today when the page comes back to the front', async () => {
		await setup();
		vi.setSystemTime(new Date('2026-12-17T13:00:00Z'));

		document.dispatchEvent(new Event('visibilitychange'));

		await expect.element(testPage.getByRole('heading', { name: 'Today' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Tomorrow' })).toBeVisible();
	});
});
