import { defined } from '#testing/defined.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { describe, expect, it, vi } from 'vitest';
import { jsonResponse } from './testResponse.js';
import {
	SCHEDULE_PAGE_SIZE,
	SCHEDULE_TYPE_OPTIONS,
	isScheduleNarrowed,
	loadPracticeSchedule,
	scheduleSearch,
	resolveScheduleRead,
	scheduleHref,
	scheduleRangeErrors,
	scheduleStaffId,
	scheduleViewFromParameters,
	toInstantRange,
	type ScheduleView
} from './visitSchedule.js';

const bare: ScheduleView = { isMine: false, doula: '', needsDoula: false, type: '' };
const now = new Date('2026-12-16T15:00:00Z');
const read = (view: Partial<ScheduleView> = {}, ownStaffId: string | undefined = 'me') =>
	resolveScheduleRead({ ...bare, ...view }, 'America/New_York', ownStaffId, now);

const from = (query: string, canMine = true, withoutPicker?: { staffId: string | undefined }) =>
	scheduleViewFromParameters(new URLSearchParams(query), canMine, withoutPicker);

describe('scheduleViewFromParameters', () => {

	it('is the current month with nothing narrowed for a bare address', () => {
		expect(from('')).toEqual({ mode: undefined, month: undefined, week: undefined, isMine: false, doula: '', needsDoula: false, type: '' });
	});

	it('reads a month, a Doula, a type and the two switches', () => {
		expect(from('month=2027-01&doula=d1&type=birth&mine=true&needsDoula=true')).toEqual({
			mode: undefined,
			week: undefined,
			month: '2027-01',
			isMine: true,
			doula: 'd1',
			needsDoula: true,
			type: 'birth'
		});
	});

	it('reads the view, and a week as the Sunday that starts it', () => {
		expect(from('view=week&week=2026-12-17')).toMatchObject({ mode: 'week', week: '2026-12-13' });
		expect(from('view=list')).toMatchObject({ mode: 'list', week: undefined });
		expect(from('view=agenda&week=soon')).toMatchObject({ mode: undefined, week: undefined });
	});

	it('takes a month that is not one, and a type that is not one, as none', () => {
		expect(from('month=soon&type=other')).toMatchObject({ month: undefined, type: '' });
		expect(from('type=birth,other,prenatal').type).toBe('birth,prenatal');
	});

	it('gives "Mine" only to a reader who is offered it', () => {
		expect(from('mine=true', false).isMine).toBe(false);
	});

	it('reads a reader without the picker’s own id as "Mine", and ignores anyone else’s and the needsDoula switch', () => {
		expect(from('doula=me&needsDoula=true', true, { staffId: 'me' })).toMatchObject({ isMine: true, doula: '', needsDoula: false });
		expect(from('doula=other', true, { staffId: 'me' })).toMatchObject({ isMine: false, doula: '' });
		expect(from('doula=me', true, { staffId: undefined }).isMine).toBe(false);
	});
});

describe('scheduleHref', () => {
	const base = '/practices/p1/schedule';

	it('is the clean path for the current month with nothing narrowed', () => {
		expect(scheduleHref(base, bare)).toBe(base);
	});

	it('writes only what was chosen', () => {
		expect(scheduleHref(base, { month: '2027-01', isMine: true, doula: 'd1', needsDoula: true, type: 'birth' })).toBe(
			`${base}?month=2027-01&mine=true&doula=d1&needsDoula=true&type=birth`
		);
	});

	it('writes the view, and the dates only of the kind the view reads', () => {
		expect(scheduleHref(base, { ...bare, mode: 'week', week: '2026-12-20', month: '2027-01' })).toBe(`${base}?view=week&week=2026-12-20`);
		expect(scheduleHref(base, { ...bare, mode: 'week' })).toBe(`${base}?view=week`);
		expect(scheduleHref(base, { ...bare, mode: 'list', month: '2027-01', week: '2026-12-20' })).toBe(`${base}?view=list&month=2027-01`);
	});

	it('round-trips through the parser', () => {
		const view: ScheduleView = { mode: 'month', month: '2027-01', isMine: false, doula: 'd1', needsDoula: false, type: 'prenatal' };

		const { searchParams } = new URL(`https://x.test${scheduleHref(base, view)}`);

		expect(scheduleViewFromParameters(searchParams, true)).toEqual(view);
	});
});

describe('narrowing', () => {
	it('says whether the address narrows beyond the month', () => {
		expect(isScheduleNarrowed({ ...bare, month: '2027-01' })).toBe(false);
		expect(isScheduleNarrowed({ ...bare, isMine: true })).toBe(true);
		expect(isScheduleNarrowed({ ...bare, doula: 'd1' })).toBe(true);
		expect(isScheduleNarrowed({ ...bare, needsDoula: true })).toBe(true);
		expect(isScheduleNarrowed({ ...bare, type: 'birth' })).toBe(true);
	});

	it('asks for the Doula named, or the reader’s own for "Mine"', () => {
		expect(scheduleStaffId(bare, 'me')).toBeUndefined();
		expect(scheduleStaffId({ ...bare, doula: 'd1' }, 'me')).toBe('d1');
		expect(scheduleStaffId({ ...bare, isMine: true }, 'me')).toBe('me');
	});

	it('words the refusals of two typed days', () => {
		expect(scheduleRangeErrors('', '').from).toBeTruthy();
	});
});

describe('resolveScheduleRead', () => {
	it('reads the month the Practice is in, in its own zone, when none is named', () => {
		const late = resolveScheduleRead(bare, 'America/New_York', 'me', new Date('2027-01-01T03:00:00Z'));

		expect(late).toMatchObject({ range: '2026-12', from: '2026-12-01', to: '2026-12-31', timeZone: 'America/New_York' });
	});

	it('reads the week, whole, when it crosses two months', () => {
		const named = read({ mode: 'week', week: '2026-12-27' });
		const current = read({ mode: 'week' });

		expect(named).toMatchObject({ range: '2026-12-27', from: '2026-12-27', to: '2027-01-02' });
		expect(current).toMatchObject({ range: '2026-12-13', from: '2026-12-13', to: '2026-12-19' });
	});

	it('reads the month named, with the Doula and the narrowings', () => {
		const filters = read({ month: '2027-02', doula: 'd1', needsDoula: true, type: 'birth' });

		expect(filters).toEqual({
			range: '2027-02',
			from: '2027-02-01',
			to: '2027-02-28',
			timeZone: 'America/New_York',
			staffId: 'd1',
			needsDoula: true,
			type: 'birth'
		});
	});
});

describe('the BFF read', () => {
	it('turns a month’s days into the half-open instants the endpoint takes', () => {
		expect(toInstantRange('2026-12-01', '2026-12-31', 'America/New_York')).toEqual({
			from: '2026-12-01T05:00:00.000Z',
			to: '2027-01-01T05:00:00.000Z'
		});
	});

	it('asks for the largest page, and names only what is narrowed', () => {
		const parameters = scheduleSearch(read({ doula: 'd1', needsDoula: true, type: 'birth' }));

		expect(parameters.get('limit')).toBe(String(SCHEDULE_PAGE_SIZE));
		expect(parameters.get('staffId')).toBe('d1');
		expect(parameters.get('offEngagement')).toBe('true');
		expect(parameters.get('type')).toBe('birth');

		expect(scheduleSearch(read()).has('staffId')).toBe(false);
	});

	it('loads a page', async () => {
		const page = { items: [], hasMore: false };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(page));

		expect(await loadPracticeSchedule(fetcher, 'p1', read())).toEqual(page);
		expect(String(fetcher.mock.calls[0]?.[0]).startsWith('/api/practices/p1/visits?')).toBe(true);
	});

	it('sends a cursor in a POST body with the days and narrowings, never in the address (#4011)', async () => {
		const page = { items: [], hasMore: false };
		const fetcher = vi.fn().mockImplementation(async () => jsonResponse(page));
		const days = { from: '2027-02-01T05:00:00.000Z', to: '2027-03-01T05:00:00.000Z' };

		expect(await loadPracticeSchedule(fetcher, 'p1', read({ month: '2027-02', doula: 'd1', needsDoula: true, type: 'birth' }), 'abc')).toEqual(page);
		await loadPracticeSchedule(fetcher, 'p1', read({ month: '2027-02' }), 'abc');

		const [narrowed, unnarrowed] = sentRequests(fetcher);
		expect(defined(narrowed)[0]).toBe('/api/practices/p1/visits/list');
		expect(defined(narrowed)[1]?.method).toBe('POST');
		expect(sentJson(defined(narrowed)[1])).toEqual({ ...days, staffId: 'd1', offEngagement: true, type: 'birth', limit: SCHEDULE_PAGE_SIZE, cursor: 'abc' });
		expect(sentJson(defined(unnarrowed)[1])).toEqual({ ...days, staffId: '', offEngagement: false, type: '', limit: SCHEDULE_PAGE_SIZE, cursor: 'abc' });
	});

	it('throws the refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ message: 'No.' }, 400));

		await expect(loadPracticeSchedule(fetcher, 'p1', read())).rejects.toThrow('No.');
	});
});

describe('the type choice', () => {
	it('is the three the Engagement’s words give', () => {
		expect(SCHEDULE_TYPE_OPTIONS.map((option) => option.label)).toEqual(['Prenatal', 'Birth', 'Postpartum']);
	});
});
