import { defined } from '#testing/defined.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetRoster } from '#lib/doulaRoster.js';
import { jsonResponse } from '#lib/testResponse.js';
import { loadedValue } from '#lib/testStreamedRead.js';
import { load, type SchedulePageData } from './+page.js';

const emptyPage = { items: [], hasMore: false };

const roster = {
	members: [
		{
			staffId: 'staff-1',
			name: 'Persephone Vandermeulen-Achterberg, CD(DONA)',
			email: 'p@example.test',
			roles: ['doula'],
			employmentType: 'employee',
			workState: 'available',
			workStateReportedAt: '2026-09-01T00:00:00Z'
		},
		{
			staffId: 'staff-2',
			name: 'Renata Alvarez',
			email: 'r@example.test',
			roles: ['owner', 'admin'],
			employmentType: 'employee',
			workState: 'available',
			workStateReportedAt: '2026-09-01T00:00:00Z'
		}
	],
	invitations: emptyPage
};

function setup(status: number, body: unknown, rosterStatus = 200) {
	const fetchMock = vi.fn(async (path: string) =>
		path.includes('/staff') ? jsonResponse(roster, rosterStatus) : jsonResponse(body, status)
	);
	vi.stubGlobal('fetch', fetchMock);
	return { fetchMock };
}

const depends = vi.fn<(...keys: string[]) => void>();

function loadEvent(search = '', roles: string[] = ['owner'], timezone = 'America/New_York') {
	const event = {
		params: { practiceId: 'practice-1' },
		url: new URL(`https://example.test/practices/practice-1/schedule${search}`),
		depends: (key: string) => depends(key),
		parent: async () => ({
			session: {
				practiceId: 'practice-1',
				staffId: 'me',
				practiceName: 'Riverside Doula Collective',
				roles,
				isContractor: false,
				hasOtherDoulas: true,
				timezone
			}
		})
	};
	return event as Parameters<typeof load>[0];
}

const scheduleCalls = (fetchMock: ReturnType<typeof setup>['fetchMock']) =>
	fetchMock.mock.calls.filter(([path]) => !path.includes('/staff'));

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T13:00:00Z') });
	forgetRoster();
});

afterEach(() => {
	depends.mockReset();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('schedule/+page.ts load', () => {
	it('reads the month the Practice is in, as the instants the BFF takes, a page of the most it gives', async () => {
		const { fetchMock } = setup(200, emptyPage);

		const result = await loadedValue<SchedulePageData>(await load(loadEvent()));

		const [path] = defined(scheduleCalls(fetchMock)[0]);
		const parameters = new URL(`https://x.test${path}`).searchParams;
		expect(parameters.get('from')).toBe('2026-12-01T05:00:00.000Z');
		expect(parameters.get('to')).toBe('2027-01-01T05:00:00.000Z');
		expect(parameters.get('limit')).toBe('100');
		expect(result.filters.range).toBe('2026-12');
		expect(result.now).toEqual(new Date('2026-12-16T13:00:00Z'));
	});

	it('reads the month the address names, and the Doula and type with it', async () => {
		const { fetchMock } = setup(200, emptyPage);

		const result = await loadedValue<SchedulePageData>(await load(loadEvent('?month=2027-01&doula=staff-1&type=birth')));

		const [path] = defined(scheduleCalls(fetchMock)[0]);
		const parameters = new URL(`https://x.test${path}`).searchParams;
		expect(parameters.get('from')).toBe('2027-01-01T05:00:00.000Z');
		expect(parameters.get('staffId')).toBe('staff-1');
		expect(parameters.get('type')).toBe('birth');
		expect(result.view).toMatchObject({ month: '2027-01', doula: 'staff-1', type: 'birth' });
	});

	it('reads a week that crosses two months as the seven days it holds', async () => {
		const { fetchMock } = setup(200, emptyPage);

		const result = await loadedValue<SchedulePageData>(await load(loadEvent('?view=week&week=2026-12-30')));

		const [path] = defined(scheduleCalls(fetchMock)[0]);
		const parameters = new URL(`https://x.test${path}`).searchParams;
		expect(parameters.get('from')).toBe('2026-12-27T05:00:00.000Z');
		expect(parameters.get('to')).toBe('2027-01-03T05:00:00.000Z');
		expect(result.filters.range).toBe('2026-12-27');
		expect(result.view).toMatchObject({ mode: 'week', week: '2026-12-27' });
	});

	it('is told to read again when the screen’s "Try again" invalidates it', async () => {
		setup(200, emptyPage);

		await load(loadEvent());

		expect(depends).toHaveBeenCalledWith('app:schedule');
	});

	it('offers an Owner the Doulas, and a Doula none, with no roster read for her', async () => {
		const { fetchMock } = setup(200, emptyPage);

		const owner = await loadedValue<SchedulePageData>(await load(loadEvent()));
		expect(owner.doulas).toEqual([{ value: 'staff-1', label: 'Persephone Vandermeulen-Achterberg, CD(DONA)' }]);

		forgetRoster();
		fetchMock.mockClear();
		const doula = await loadedValue<SchedulePageData>(await load(loadEvent('', ['doula'])));
		expect(doula.doulas).toEqual([]);
		expect(fetchMock.mock.calls.some(([path]) => path.includes('/staff'))).toBe(false);
	});

	it('keeps the list standing when the roster fails, and reads it again next time', async () => {
		const { fetchMock } = setup(200, emptyPage, 500);

		const result = await loadedValue<SchedulePageData>(await load(loadEvent()));
		expect(result.isRosterUnavailable).toBe(true);
		expect(result.doulas).toEqual([]);

		await load(loadEvent());
		await vi.waitFor(() => expect(fetchMock.mock.calls.filter(([path]) => path.includes('/staff'))).toHaveLength(2));
	});

	it('reads the roster once for a visit and again after a minute', async () => {
		const { fetchMock } = setup(200, emptyPage);
		const rosterReads = () => fetchMock.mock.calls.filter(([path]) => path.includes('/staff')).length;

		await load(loadEvent());
		await load(loadEvent('?type=birth'));
		expect(rosterReads()).toBe(1);

		vi.setSystemTime(new Date('2026-12-16T13:02:00Z'));
		await load(loadEvent());
		expect(rosterReads()).toBe(2);
	});
});
