import { describe, expect, it, vi } from 'vitest';
import { addDays } from './dayRange.js';
import {
	alternate,
	changedDays,
	dayCount,
	daysHeld,
	draftOf,
	fillErrors,
	keepStretch,
	listWords,
	nobodyDays,
	saveOnCallDays,
	storedWords,
	stretchDraft,
	stretchErrors,
	stretchWords,
	type DoulaDraft,
	type FillAnswers
} from './onCallDays.js';
import { jsonResponse } from './testResponse.js';

const WINDOW = { start: '2026-10-09', end: '2026-11-12' };

const doula = (staffId: string, ...stretches: [string, string][]): DoulaDraft => ({
	staffId,
	name: staffId,
	stretches: stretches.map(([from, to]) => stretchDraft(from, to))
});

const held = (each: DoulaDraft) => daysHeld(WINDOW, each.stretches);
const answers = (over: Partial<FillAnswers> = {}) => ({ first: 'maya', second: 'priya', turns: 'nights' as const, from: WINDOW.start, ...over });

describe('the days a Doula holds', () => {
	it('is every on-call day with no stretch, and each stretch cut to them in order otherwise', () => {
		expect(held(doula('maya'))).toEqual([WINDOW]);
		expect(held(doula('maya', ['2026-11-10', ''], ['', '2026-10-10'], ['2026-09-01', '2026-09-05']))).toEqual([
			{ start: '2026-10-09', end: '2026-10-10' },
			{ start: '2026-11-10', end: '2026-11-12' }
		]);
	});

	it('counts across the end of daylight saving', () => {
		expect(dayCount([WINDOW])).toBe(35);
		expect(dayCount([])).toBe(0);
	});

	it('leaves the days nobody holds, from a day on', () => {
		const doulas = [doula('maya', ['2026-10-09', '2026-10-20']), doula('priya', ['2026-10-23', '2026-11-10'])];
		expect(nobodyDays(WINDOW, doulas, '2026-01-01')).toEqual([
			{ start: '2026-10-21', end: '2026-10-22' },
			{ start: '2026-11-11', end: '2026-11-12' }
		]);
		expect(nobodyDays(WINDOW, doulas, '2026-10-22')[0]).toEqual({ start: '2026-10-22', end: '2026-10-22' });
	});
});

describe('the words for days', () => {
	it('says a stretch on this birth by its days there, and one outside as it is stored', () => {
		expect(stretchWords(WINDOW, { from: '', to: '2026-10-12' })).toBe('Oct 9 to Oct 12');
		expect(stretchWords(WINDOW, { from: '2026-09-01', to: '2026-09-01' })).toBe('Sep 1');
		expect(storedWords({ from: '2026-12-01' })).toBe('from Dec 1');
		expect(storedWords({ to: '2026-09-01' })).toBe('until Sep 1');
		expect(listWords([{ start: '2026-10-09', end: '2026-10-09' }, { start: '2026-10-11', end: '2026-10-12' }])).toBe('Oct 9, 11 to 12');
	});
});

describe('one stretch beside the others', () => {
	const other = stretchDraft('2026-10-20', '2026-10-25');

	it('needs a day, in order, that no other stretch holds', () => {
		expect(stretchErrors(stretchDraft(), [])).toEqual({ from: 'Enter a first day or a last day' });
		expect(stretchErrors(stretchDraft('2026-10-12', '2026-10-11'), [])).toEqual({ to: 'The last day must be on or after the first day' });
		expect(stretchErrors(stretchDraft('2026-10-25', ''), [other])).toEqual({ from: 'These days overlap Oct 20 to Oct 25' });
		expect(stretchErrors(stretchDraft('', '2026-10-19'), [other])).toEqual({});
		expect(stretchErrors({ ...other, to: '2026-10-26' }, [other])).toEqual({});
	});

	it('is kept in the order of the days, in place of itself', () => {
		const maya: DoulaDraft = { staffId: 'maya', name: 'Maya', stretches: [other] };
		const added = stretchDraft('2026-10-09', '2026-10-10');
		keepStretch(maya, added);
		keepStretch(maya, { ...other, to: '2026-10-22' });
		expect(maya.stretches.map(({ id, to }) => [id, to])).toEqual([
			[added.id, '2026-10-10'],
			[other.id, '2026-10-22']
		]);
	});
});

describe('two Doulas who alternate', () => {
	it('gives every other day to each, and leaves a third Doula as is', () => {
		const third = doula('lena', ['2026-10-09', '2026-10-09']);
		const [maya, priya, lena] = alternate([doula('maya'), doula('priya'), third], answers(), WINDOW);
		expect(maya!.stretches).toHaveLength(18);
		expect(priya!.stretches).toHaveLength(17);
		expect(held(maya!)[1]).toEqual({ start: '2026-10-11', end: '2026-10-11' });
		expect(held(priya!)[0]).toEqual({ start: '2026-10-10', end: '2026-10-10' });
		expect(nobodyDays(WINDOW, [maya!, priya!], WINDOW.start)).toEqual([]);
		expect(lena).toBe(third);
	});

	it('gives weeks, the last one cut at the last on-call day', () => {
		const [maya, priya] = alternate([doula('maya'), doula('priya')], { ...answers(), turns: 'weeks', from: '2026-10-28' }, WINDOW);
		expect(held(maya!)).toEqual([
			{ start: '2026-10-09', end: '2026-10-27' },
			{ start: '2026-10-28', end: '2026-11-03' },
			{ start: '2026-11-11', end: '2026-11-12' }
		]);
		expect(held(priya!)).toEqual([
			{ start: '2026-10-09', end: '2026-10-27' },
			{ start: '2026-11-04', end: '2026-11-10' }
		]);
	});

	it('keeps what was held before the first day, and drops the rest', () => {
		const [maya] = alternate([doula('maya', ['2026-10-10', '2026-10-30'], ['2026-11-02', '']), doula('priya')], answers({ from: '2026-10-20' }), WINDOW);
		expect(held(maya!)[0]).toEqual({ start: '2026-10-10', end: '2026-10-19' });
		expect(held(maya!)[1]).toEqual({ start: '2026-10-20', end: '2026-10-20' });
	});

	it('names each answer missing', () => {
		expect(fillErrors({ first: '', second: '', turns: undefined, from: '' }, WINDOW)).toEqual({
			first: 'Select who is on call first',
			second: 'Select who is on call next',
			turns: 'Select every other night or every other week',
			from: 'Enter the day they start'
		});
		expect(fillErrors(answers({ second: 'maya' }), WINDOW)).toEqual({ second: 'Select a different Doula' });
		expect(fillErrors(answers(), WINDOW)).toEqual({});
	});

	it.each([addDays(WINDOW.start, -1), addDays(WINDOW.end, 1)])('refuses a first day outside the on-call days: %s', (from) => {
		expect(fillErrors(answers({ from }), WINDOW)).toEqual({ from: 'Enter a day from Oct 9 to Nov 12' });
	});

	it('refuses a first day that leaves one Doula no turn', () => {
		const message = { from: 'Enter a day that leaves a turn for each Doula' };
		expect(fillErrors(answers({ from: WINDOW.end }), WINDOW)).toEqual(message);
		expect(fillErrors(answers({ turns: 'weeks', from: '2026-11-06' }), WINDOW)).toEqual(message);
		expect(fillErrors(answers({ turns: 'weeks', from: '2026-11-05' }), WINDOW)).toEqual({});
	});
});

describe('the save', () => {
	const read = [
		{ staffId: 'maya', name: 'Maya', stretches: [{ from: '2026-10-09' }] },
		{ staffId: 'priya', name: 'Priya', stretches: [] }
	];

	it('names only the Doulas whose days changed, an open end left out', () => {
		const doulas = read.map((each) => draftOf(each));
		expect(changedDays(doulas, read)).toEqual([]);
		keepStretch(doulas[1]!, stretchDraft('', '2026-10-20'));
		expect(changedDays(doulas, read)).toEqual([{ staffId: 'priya', stretches: [{ to: '2026-10-20' }] }]);
	});

	it('sends them in one request, and says why it was refused', async () => {
		const sent = [{ staffId: 'maya', stretches: [] }];
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ doulas: sent }));
		await saveOnCallDays(fetcher, { practiceId: 'p', engagementId: 'e' }, sent);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/p/engagements/e/on-call-days', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ doulas: sent })
		});

		const refusing = vi.fn().mockResolvedValue(jsonResponse({ code: 'not_found', message: 'Not on this birth' }, 404));
		await expect(saveOnCallDays(refusing, { practiceId: 'p', engagementId: 'e' }, sent)).rejects.toThrow('Not on this birth');
	});
});
