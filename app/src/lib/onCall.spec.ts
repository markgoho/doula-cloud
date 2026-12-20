import { describe, expect, it, vi } from 'vitest';
import {
	clearGap,
	describeNoWindow,
	engagementOnCallPath,
	FROM_BEFORE_TODAY,
	isOnCallNarrowed,
	loadEngagementOnCall,
	onCallEmptyNextStep,
	onCallHref,
	onCallEmptyWords,
	onCallFromToday,
	onCallStep,
	onCallViewFromParameters,
	resolveOnCallRead,
	rosterPath,
	rosterRangeErrors,
	saveGap,
	saveNarrowing,
	TOO_MANY_DAYS,
	tonightLine,
	nobodyWhen,
	coveringWords,
	onCallDaysOf,
	personWords,
	ownStartWords,
	type OnCallView,
	type RosterWindow
} from './onCall.js';
import { jsonResponse } from './testResponse.js';
import { defined } from '#testing/defined.js';
import { sentRequests } from '#testing/sentRequests.js';

const EASTERN = 'America/New_York';
const TOKYO = 'Asia/Tokyo';
// 9:30pm Saturday the 17th in New York, already Sunday the 18th in Tokyo.
const now = new Date('2026-10-18T01:30:00Z');
const TODAY = '2026-10-17';
const BASE = '/practices/practice-1/on-call';

const view = (overrides: Partial<OnCallView> = {}): OnCallView => ({
	preset: 30,
	isMine: false,
	doula: '',
	needsCover: false,
	by: 'births',
	...overrides
});

function windowRow(overrides: Partial<RosterWindow> = {}): RosterWindow {
	return {
		engagementId: 'eng-1',
		clientName: 'Ada Whitfield',
		dueDate: '2026-10-30',
		window: { start: '2026-10-09', end: '2026-11-13' },
		onCall: [{ staffId: 'staff-1', name: 'Maya Primary', from: '2026-10-09', to: '2026-11-13', narrowed: false }],
		gaps: [],
		unstaffedDays: [],
		uncovered: false,
		...overrides
	};
}

const outOfReach = (startsAt: string, endsAt: string, coveringStaffName?: string) => ({
	id: 'gap-1',
	engagementId: 'eng-1',
	staffId: 'staff-1',
	staffName: 'Maya Primary',
	startsAt,
	endsAt,
	coveringStaffName
});

const days = { from: TODAY, to: '2026-11-15' };
const nobodyTonight = { holders: [], isNobody: true };
const tonightHeld = { holders: [{ staffId: 'staff-1', name: 'Maya Primary' }], isNobody: false };

const read = (query: string, canMine = true, withoutPicker?: { staffId: string | undefined }) =>
	onCallViewFromParameters(new URLSearchParams(query), canMine, withoutPicker);

describe('reading the narrowing off the address', () => {

	it('opens on the next 30 days when the address names none', () => {
		expect(read('')).toEqual(view());
	});

	it('reads tonight, the next 7 days, and a chosen range', () => {
		expect(read('days=tonight').preset).toBe(1);
		expect(read('days=7').preset).toBe(7);
		expect(read('days=90').preset).toBe(30);
		expect(read('from=2026-10-20&to=2026-10-22').chosen).toEqual({ from: '2026-10-20', to: '2026-10-22' });
		expect(read('from=2026-10-20').chosen).toEqual({ from: '2026-10-20', to: '' });
		expect(read('to=2026-10-22').chosen).toEqual({ from: '', to: '2026-10-22' });
	});

	it('reads Mine only for a reader who is offered it', () => {
		expect(read('mine=true').isMine).toBe(true);
		expect(read('mine=true', false).isMine).toBe(false);
	});

	it('reads a Doula and Needing cover', () => {
		expect(read('doula=staff-2&cover=needed')).toEqual(view({ doula: 'staff-2', needsCover: true }));
	});

	it('reads what the timeline shows, and drops Needing cover from the Doulas', () => {
		expect(read('show=doulas').by).toBe('doulas');
		expect(read('show=births').by).toBe('births');
		expect(read('show=doulas&cover=needed').needsCover).toBe(false);
	});

	it('gives a reader with no Doula picker her own id as Mine and ignores any other', () => {
		const own = { staffId: 'staff-1' };
		expect(read('doula=staff-1', true, own)).toEqual(view({ isMine: true }));
		expect(read('doula=staff-2&cover=needed', true, own)).toEqual(view());
	});
});

describe('the address for a view', () => {
	it('writes only what a reader chose', () => {
		expect(onCallHref(BASE, view())).toBe(BASE);
		expect(onCallHref(BASE, view({ preset: 1 }))).toBe(`${BASE}?days=tonight`);
		expect(onCallHref(BASE, view({ preset: 7 }))).toBe(`${BASE}?days=7`);
		expect(onCallHref(BASE, view({ chosen: { from: '2026-10-20', to: '2026-10-22' } }))).toBe(
			`${BASE}?from=2026-10-20&to=2026-10-22`
		);
		expect(onCallHref(BASE, view({ isMine: true, doula: 'staff-2', needsCover: true }))).toBe(
			`${BASE}?mine=true&doula=staff-2&cover=needed`
		);
		expect(onCallHref(BASE, view({ by: 'doulas', needsCover: true }))).toBe(`${BASE}?show=doulas`);
	});

	it('says whether anything beyond the default is named', () => {
		expect(isOnCallNarrowed(view())).toBe(false);
		for (const change of [
			{ preset: 7 },
			{ chosen: { from: '', to: '' } },
			{ isMine: true },
			{ doula: 'a' },
			{ needsCover: true },
			{ by: 'doulas' }
		] as Partial<OnCallView>[]) {
			expect(isOnCallNarrowed(view(change))).toBe(true);
		}
	});

	it('asks the BFF for exactly those births', () => {
		expect(rosterPath('practice-1', { from: '2026-10-01', to: '2026-10-31' })).toBe(
			'/api/practices/practice-1/on-call?from=2026-10-01&to=2026-10-31'
		);
		expect(
			rosterPath('practice-1', { from: TODAY, to: TODAY, staffId: 'staff-2', needsCover: true })
		).toBe(`/api/practices/practice-1/on-call?from=${TODAY}&to=${TODAY}&staffId=staff-2&cover=needed`);
	});
});

describe('the days a view reads', () => {
	it('is today in the Practice’s zone, not the reader’s (ADR-0036)', () => {
		expect(resolveOnCallRead(view(), EASTERN, undefined, now).days).toEqual({ from: TODAY, to: '2026-11-15' });
		expect(resolveOnCallRead(view(), TOKYO, undefined, now).days).toEqual({ from: '2026-10-18', to: '2026-11-16' });
		expect(resolveOnCallRead(view({ preset: 1 }), EASTERN, undefined, now).days).toEqual({ from: TODAY, to: TODAY });
	});

	it('refuses a From before today, and a range over 92 days, in the BFF’s words', () => {
		const early = view({ chosen: { from: '2026-10-16', to: '2026-10-20' } });
		expect(resolveOnCallRead(early, EASTERN, undefined, now).errors).toEqual({ from: FROM_BEFORE_TODAY });
		const long = view({ chosen: { from: TODAY, to: '2027-03-01' } });
		expect(resolveOnCallRead(long, EASTERN, undefined, now)).toEqual({ errors: { to: TOO_MANY_DAYS }, isEmpty: false });
		expect(resolveOnCallRead(view({ chosen: { from: '', to: '' } }), EASTERN, undefined, now).filters).toBeUndefined();
	});

	it('reads Mine as her own id, a Doula as hers, and no Doula as everyone', () => {
		expect(resolveOnCallRead(view({ isMine: true }), EASTERN, 'staff-1', now).filters?.staffId).toBe('staff-1');
		expect(resolveOnCallRead(view({ doula: 'staff-2' }), EASTERN, 'staff-1', now).filters?.staffId).toBe('staff-2');
		expect(resolveOnCallRead(view(), EASTERN, 'staff-1', now).filters?.staffId).toBeUndefined();
	});

	it('carries Needing cover to the BFF', () => {
		const { filters } = resolveOnCallRead(view({ needsCover: true }), EASTERN, 'staff-1', now);
		expect(filters).toMatchObject({ needsCover: true });
	});

	it('reads Mine beside a different Doula as nothing to show', () => {
		expect(resolveOnCallRead(view({ isMine: true, doula: 'staff-2' }), EASTERN, 'staff-1', now).isEmpty).toBe(true);
		expect(resolveOnCallRead(view({ isMine: true, doula: 'staff-1' }), EASTERN, 'staff-1', now).isEmpty).toBe(false);
	});
});

describe('stepping the days', () => {
	it('steps later by the days’ own length, landing on a preset when it is one', () => {
		const later = onCallStep(view({ preset: 1 }), 1, EASTERN, now);
		expect(later?.days).toEqual({ from: '2026-10-18', to: '2026-10-18' });
		expect(later?.view.chosen).toEqual(later?.days);
	});

	it('stops Earlier at today: from today there is none, and a step that would pass it lands on it', () => {
		expect(onCallStep(view(), -1, EASTERN, now)).toBeUndefined();
		const chosen = view({ chosen: { from: '2026-10-20', to: '2026-10-26' } });
		const earlier = onCallStep(chosen, -1, EASTERN, now);
		expect(earlier?.days).toEqual({ from: TODAY, to: '2026-10-23' });
		expect(earlier?.view.chosen).toBeUndefined();
	});

	it('has no step where the days are not a range', () => {
		expect(onCallStep(view({ chosen: { from: '', to: '' } }), 1, EASTERN, now)).toBeUndefined();
	});
});

describe('the way on from an empty result', () => {
	const next = { engagementId: 'eng-9', clientName: 'Testa Moreau', from: '2027-01-12' };

	it('goes to the next birth by name and day, for as many days as were shown', () => {
		expect(onCallEmptyNextStep(view({ preset: 7 }), next, { from: TODAY, to: '2026-10-23' })).toEqual({
			label: 'Testa Moreau, from Jan 12',
			view: view({ preset: 7, chosen: { from: '2027-01-12', to: '2027-01-18' } })
		});
	});

	it('has none to go to when the BFF names no next birth', () => {
		expect(onCallEmptyNextStep(view(), undefined, days)).toBeUndefined();
		expect(onCallEmptyNextStep(view(), next, undefined)).toBeUndefined();
	});

	it('goes to every birth when Needing cover found none, whatever comes next', () => {
		expect(onCallEmptyNextStep(view({ needsCover: true }), next, days)).toEqual({ label: 'Show all births', view: view() });
	});
});

describe('the way back to today', () => {
	it('is the same days from today, a preset when it is one', () => {
		expect(onCallFromToday(view({ chosen: { from: '2026-10-24', to: '2026-10-30' } }), EASTERN, now)).toEqual(view({ preset: 7 }));
		expect(onCallFromToday(view({ chosen: { from: '2026-10-24', to: '2026-10-26' } }), EASTERN, now)).toEqual(
			view({ chosen: { from: TODAY, to: '2026-10-19' } })
		);
	});

	it('is nothing while today is the first day shown', () => {
		expect(onCallFromToday(view(), EASTERN, now)).toBeUndefined();
		expect(onCallFromToday(view({ chosen: { from: '', to: '' } }), EASTERN, now)).toBeUndefined();
	});
});

describe('what an empty range says', () => {
	it('says it once, by who it asks about', () => {
		expect(onCallEmptyWords({})).toBe('No births on call');
		expect(onCallEmptyWords({ isMine: true })).toBe('No births for you');
		expect(onCallEmptyWords({ doulaName: 'Priya Raman' })).toBe('No births for Priya Raman');
		expect(onCallEmptyWords({ needsCover: true, doulaName: 'Priya Raman' })).toBe('Every birth is covered');
	});
});

const refused = (details: Record<string, string>, status = 400) =>
	jsonResponse({ code: 'INVALID_ARGUMENT', message: 'The days could not be shown.', details }, status);

describe('refusals the BFF sends for the days', () => {

	it('maps details.from and details.to onto the fields', async () => {
		await expect(rosterRangeErrors(refused({ from: FROM_BEFORE_TODAY, to: TOO_MANY_DAYS }))).resolves.toEqual({
			from: FROM_BEFORE_TODAY,
			to: TOO_MANY_DAYS
		});
		await expect(rosterRangeErrors(refused({ to: TOO_MANY_DAYS }))).resolves.toEqual({ to: TOO_MANY_DAYS });
	});

	it('says nothing for a refusal that is not about the days', async () => {
		await expect(rosterRangeErrors(refused({ order: 'Choose an order this list offers.' }))).resolves.toBeUndefined();
		await expect(rosterRangeErrors(refused({ from: 'x' }, 500))).resolves.toBeUndefined();
	});
});

describe('the words a reader meets', () => {
	it('says why a birth has no days, in her language', () => {
		expect(describeNoWindow('no_due_date')).toBe('Add a due date to see on-call days.');
		expect(describeNoWindow('no_due_date_no_doula')).toBe('Add a due date and a Doula.');
		expect(describeNoWindow('nobody_attached')).toBe('No Doula');
		expect(describeNoWindow('postpartum')).toContain('Postpartum');
		expect(describeNoWindow('completed')).toContain('Care has ended');
	});

	// #2220: the same reason is given after a loss and after an early live
	// birth, so the words are true for both and name no baby.
	it('says the pregnancy ended, not that a baby arrived, when it ended before on call started', () => {
		expect(describeNoWindow('ended_before_start')).toBe('The pregnancy ended before on call would have started.');
	});

	it('names no baby in any reason that can follow a loss, and never says window', () => {
		for (const reason of ['no_due_date', 'nobody_attached', 'completed', 'ended_before_start', 'something_new']) {
			expect(describeNoWindow(reason)).not.toMatch(/\b(baby|arrived|window)\b/i);
		}
	});

	it('states plainly that there are no days for a reason it has not met', () => {
		expect(describeNoWindow('something_new')).toBe('There are no on-call days for this work.');
	});

});

describe('who holds a birth tonight', () => {
	it('says nothing for a birth not on call tonight, and names the holder of a one-Doula birth', () => {
		expect(tonightLine(windowRow())).toBeUndefined();
		expect(tonightLine(windowRow({ tonight: tonightHeld }))).toBe('Tonight: Maya Primary');
	});

	it('says nobody when nobody does', () => {
		expect(tonightLine(windowRow({ tonight: nobodyTonight }))).toBe('Tonight: nobody');
	});

	describe('when nobody does', () => {
		const at = new Date('2026-10-17T20:00:00Z');
		const gap = outOfReach;

		it('says "now" while a time a Doula cannot be reached nobody covers is open, and "tonight" otherwise', () => {
			const open = gap('2026-10-17T10:00:00Z', '2026-10-18T10:00:00Z');
			expect(nobodyWhen([open], at)).toBe('now');
			expect(nobodyWhen([gap('2026-10-17T22:00:00Z', '2026-10-18T10:00:00Z')], at)).toBe('tonight');
			expect(nobodyWhen([gap('2026-10-17T10:00:00Z', '2026-10-17T12:00:00Z')], at)).toBe('tonight');
			expect(nobodyWhen([{ ...open, coveringStaffName: 'Bo Ng' }], at)).toBe('tonight');
			expect(nobodyWhen([], at)).toBe('tonight');
		});

		it('leads the line with that word', () => {
			const open = windowRow({ tonight: nobodyTonight, gaps: [gap('2026-10-17T10:00:00Z', '2026-10-18T10:00:00Z')] });
			expect(tonightLine(open, undefined, at)).toBe('Now: nobody');
			expect(tonightLine(windowRow({ tonight: nobodyTonight }), undefined, at)).toBe('Tonight: nobody');
		});
	});

	it('says "you" where the holder is the reader, and where the reader is the one covered', () => {
		expect(tonightLine(windowRow({ tonight: tonightHeld }), 'staff-1')).toBe('Tonight: you');
		const covering = { staffId: 'staff-2', name: 'Lena Vasquez', coveringFor: 'Maya Primary' };
		const gap = { id: 'gap-1', engagementId: 'eng-1', staffId: 'staff-1', staffName: 'Maya Primary', startsAt: '', endsAt: '', coveringStaffId: 'staff-2' };
		const row = windowRow({ tonight: { holders: [covering], isNobody: false }, gaps: [gap] });

		expect(tonightLine(row, 'staff-1')).toBe('Tonight: Lena Vasquez, covering for you');
		expect(tonightLine(row, 'staff-2')).toBe('Tonight: you, covering for Maya Primary');
	});

	it('names the covering Doula and whom she covers', () => {
		const covering = { staffId: 'staff-2', name: 'Lena Vasquez', coveringFor: 'Marisol Terrazas' };
		const row = windowRow({ tonight: { holders: [covering], isNobody: false } });

		expect(tonightLine(row)).toBe('Tonight: Lena Vasquez, covering for Marisol Terrazas');
	});

	it('names the holder when more than one Doula is on the birth', () => {
		const two = windowRow({
			onCall: [
				{ staffId: 'staff-1', name: 'Maya Primary', from: '2026-10-09', to: '2026-10-20', narrowed: true },
				{ staffId: 'staff-2', name: 'Bo Ng', from: '2026-10-21', to: '2026-11-13', narrowed: true }
			],
			tonight: tonightHeld
		});

		expect(tonightLine(two)).toBe('Tonight: Maya Primary');
	});

});

describe('the reader and a gap’s cover in words', () => {
	it('is "you" for the reader, capitalized at the start of a line, and a name for anyone else', () => {
		expect(personWords('staff-1', 'Maya Primary', 'staff-1')).toBe('you');
		expect(personWords('staff-1', 'Maya Primary', 'staff-1', true)).toBe('You');
		expect(personWords('staff-1', 'Maya Primary', 'staff-2')).toBe('Maya Primary');
		expect(personWords('staff-1', 'Maya Primary', undefined)).toBe('Maya Primary');
	});

	it('says who covers in one set of words, and "covered" when her name did not arrive', () => {
		expect(coveringWords(false, undefined, 'staff-1')).toBe('nobody covering');
		expect(coveringWords(true, { staffId: 'staff-2', name: 'Lena Vasquez' }, 'staff-1')).toBe('Lena Vasquez covering');
		expect(coveringWords(true, { staffId: 'staff-1', name: 'Maya Primary' }, 'staff-1')).toBe('you covering');
		expect(coveringWords(true, undefined, 'staff-1')).toBe('covered');
		expect(coveringWords(true, { staffId: 'staff-2' }, 'staff-1')).toBe('covered');
	});

});

describe('this week on the roster', () => {
	const week = view({ preset: 0 });

	it('starts today, since the roster offers no past day, and ends on the Sunday', () => {
		expect(onCallDaysOf(week, EASTERN, now)).toEqual({ days: { from: '2026-10-17', to: '2026-10-18' } });
		expect(resolveOnCallRead(week, EASTERN, 'staff-1', now).filters).toEqual({ from: '2026-10-17', to: '2026-10-18' });
	});

	it('is written and read as days=week', () => {
		expect(onCallHref(BASE, week)).toBe(`${BASE}?days=week`);
		expect(onCallViewFromParameters(new URLSearchParams('days=week'), false).preset).toBe(0);
		expect(isOnCallNarrowed(week)).toBe(true);
	});

	it('steps later by the whole week and has no earlier step', () => {
		expect(onCallStep(week, 1, EASTERN, now)?.days).toEqual({ from: '2026-10-19', to: '2026-10-25' });
		expect(onCallStep(week, -1, EASTERN, now)).toBeUndefined();
	});

	it('leaves chosen days and other presets as they are', () => {
		expect(onCallDaysOf(view({ chosen: { from: '2026-10-20', to: '2026-10-22' } }), EASTERN, now).days).toEqual({ from: '2026-10-20', to: '2026-10-22' });
		expect(onCallDaysOf(view({ preset: 7 }), EASTERN, now).days).toEqual({ from: '2026-10-17', to: '2026-10-23' });
	});
});

describe('the calls the screens make', () => {
	it('loads one birth s panel', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(jsonResponse({ noWindowReason: 'no_due_date' }));

		await loadEngagementOnCall(fetcher, 'practice-1', 'eng-1');

		expect(fetcher).toHaveBeenCalledWith(
			engagementOnCallPath('practice-1', 'eng-1')
		);
	});

	it('throws a refusal the panel can read a field off', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(jsonResponse('engagement not found', 404));

		await expect(
			loadEngagementOnCall(fetcher, 'practice-1', 'eng-1')
		).rejects.toThrow('engagement not found');
	});

	it('posts a new gap and puts an edited one', async () => {
		const draft = {
			staffId: 'staff-1',
			startsAt: '2026-10-17T22:00:00.000Z',
			endsAt: '2026-10-18T10:00:00.000Z',
			reason: 'Wedding',
			coveringStaffId: undefined,
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ id: 'gap-1' }));

		await saveGap(fetcher, 'practice-1', 'eng-1', draft);
		expect(fetcher.mock.calls[0]?.[0]).toBe(
			'/api/practices/practice-1/engagements/eng-1/coverage-gaps'
		);
		expect(defined(sentRequests(fetcher)[0]?.[1]).method).toBe('POST');

		await saveGap(fetcher, 'practice-1', 'eng-1', draft, 'gap-1');
		expect(fetcher.mock.calls[1]?.[0]).toBe(
			'/api/practices/practice-1/engagements/eng-1/coverage-gaps/gap-1'
		);
		expect(defined(sentRequests(fetcher)[1]?.[1]).method).toBe('PUT');
	});

	it('throws the refusal the gap form puts on its own controls', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(
				jsonResponse('Choose a doula who is on this birth.', 400)
			);

		await expect(
			saveGap(fetcher, 'practice-1', 'eng-1', {
				staffId: 'nobody',
				startsAt: '2026-10-17T22:00:00.000Z',
				endsAt: '2026-10-18T10:00:00.000Z',
				reason: undefined,
				coveringStaffId: undefined,
			})
		).rejects.toThrow('Choose a doula');
	});

	it('clears a gap, and reports a refusal to clear it', async () => {
		const ok = vi.fn().mockResolvedValue(jsonResponse(undefined, 204));
		await clearGap(ok, 'practice-1', 'eng-1', 'gap-1');
		expect(ok).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/eng-1/coverage-gaps/gap-1',
			{ method: 'DELETE' }
		);

		const refusing = vi
			.fn()
			.mockResolvedValue(jsonResponse('This coverage gap was not found.', 404));
		await expect(
			clearGap(refusing, 'practice-1', 'eng-1', 'gap-1')
		).rejects.toThrow('not found');
	});

	it('states and clears a narrowing, and reports a refusal', async () => {
		const ok = vi
			.fn()
			.mockResolvedValue(jsonResponse({ from: undefined, to: '2026-10-22' }));
		await saveNarrowing(ok, 'practice-1', 'eng-1', 'staff-1', {
			from: undefined,
			to: '2026-10-22',
		});
		expect(ok).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/eng-1/attachments/staff-1/on-call',
			{
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ from: undefined, to: '2026-10-22' }),
			}
		);

		const refusing = vi
			.fn()
			.mockResolvedValue(jsonResponse('This doula is not on this birth.', 404));
		await expect(
			saveNarrowing(refusing, 'practice-1', 'eng-1', 'staff-9', {
				from: undefined,
				to: undefined,
			})
		).rejects.toThrow('not on this birth');
	});
});

describe('a birth’s own start', () => {
	it('says the grant-day start', () => {
		expect(ownStartWords({ startRule: 'attachment_granted' })).toBe('On call from the start');
	});

	it('says its own week', () => {
		expect(ownStartWords({ startRule: 'gestational_week', startWeek: 38 })).toBe('On call from week 38');
	});
});
