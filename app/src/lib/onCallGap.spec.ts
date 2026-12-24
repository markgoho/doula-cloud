import { describe, expect, it } from 'vitest';
import type { EngagementOnCall } from '#lib/onCall.js';
import { barSegmentsOf, barSourceOf, gapCover } from './onCallGap.js';

const CLOCK = { timeZone: 'America/New_York', changesAt: '08:00' };
const practice = { startRule: 'gestational_week' as const, startWeek: 37, graceDays: 14 };
const rule = { ...practice, overridden: false, practice };

const onCall = (overrides: Partial<EngagementOnCall> = {}): EngagementOnCall => ({
	window: { start: '2026-12-01', end: '2027-01-30' },
	rule,
	doulas: [
		{ staffId: 'priya', name: 'Priya Raman', stretches: [], onCall: [{ start: '2026-12-01', end: '2027-01-03' }], otherBirthsTonight: 0 },
		{ staffId: 'bethany', name: 'Bethany Kroll', stretches: [], onCall: [{ start: '2027-01-04', end: '2027-01-30' }], otherBirthsTonight: 0 }
	],
	gaps: [],
	...overrides
});

const away = {
	id: 'gap-1',
	engagementId: 'e',
	staffId: 'priya',
	staffName: 'Priya Raman',
	startsAt: '2026-12-16T23:00:00Z',
	endsAt: '2026-12-17T15:00:00Z'
};

describe('gapCover', () => {
	const now = new Date('2026-12-16T20:00:00Z');

	it('says tonight, from when to when, for a time that has not begun', () => {
		const cover = gapCover(onCall({ gaps: [away] }), CLOCK, now);

		expect(cover).toMatchObject({ when: 'Tonight, 6:00pm to Thu Dec 17, 10:00am', start: '2026-12-16', end: '2026-12-17', gapIds: ['gap-1'] });
	});

	it('says until when for a time that is open now', () => {
		const cover = gapCover(onCall({ gaps: [away] }), CLOCK, new Date('2026-12-17T01:00:00Z'));

		expect(cover?.when).toBe('Until Thu Dec 17, 10:00am');
	});

	it('is still the night before at 2am, with the clock alone for a time later that morning', () => {
		const cover = gapCover(onCall({ gaps: [away] }), CLOCK, new Date('2026-12-17T07:00:00Z'));

		expect(cover).toMatchObject({ when: 'Until 10:00am', start: '2026-12-16', end: '2026-12-17' });
	});

	it('leaves out at 2am a time that starts once on call has changed over', () => {
		const later = { ...away, startsAt: '2026-12-17T23:00:00Z', endsAt: '2026-12-18T03:00:00Z' };

		expect(gapCover(onCall({ gaps: [later] }), CLOCK, new Date('2026-12-17T07:00:00Z'))).toMatchObject({ when: 'Dec 17', gaps: [later] });
	});

	it('answers for the gap that was pressed, not only the first', () => {
		const later = { ...away, id: 'gap-2', startsAt: '2026-12-22T23:00:00Z', endsAt: '2026-12-23T15:00:00Z' };
		const gaps = [away, later];

		expect(gapCover(onCall({ gaps }), CLOCK, now, { start: '2026-12-16', end: '2026-12-16' })).toMatchObject({ gapIds: ['gap-1'], end: '2026-12-17' });
		expect(gapCover(onCall({ gaps }), CLOCK, now, { start: '2026-12-22', end: '2026-12-22' })).toMatchObject({ gapIds: ['gap-2'], gaps: [later] });
		expect(gapCover(onCall({ gaps }), CLOCK, now, { start: '2026-12-29', end: '2026-12-29' })).toBeUndefined();
	});

	it('starts the cover today for a time that began yesterday and is still open', () => {
		const cover = gapCover(onCall({ gaps: [away] }), CLOCK, new Date('2026-12-17T13:30:00Z'));

		expect(cover).toMatchObject({ when: 'Until 10:00am', start: '2026-12-17', end: '2026-12-17', gapIds: ['gap-1'] });
	});

	it('names no cover for a time somebody covers', () => {
		const cover = gapCover(onCall({ gaps: [{ ...away, coveringStaffId: 'bethany', coveringStaffName: 'Bethany Kroll' }] }), CLOCK, now);

		expect(cover).toBeUndefined();
	});

	it('falls back to the first hole in the bar when no recorded time is behind it', () => {
		const cover = gapCover(onCall({ doulas: [{ staffId: 'priya', name: 'Priya Raman', stretches: [], onCall: [{ start: '2026-12-20', end: '2027-01-03' }], otherBirthsTonight: 0 }], window: { start: '2026-12-16', end: '2027-01-03' } }), CLOCK, now);

		expect(cover).toEqual({ when: 'Dec 16 to Dec 19', start: '2026-12-16', end: '2026-12-19', gapIds: [], gaps: [] });
	});

	it('finds no gap when every day is held', () => {
		expect(gapCover(onCall(), CLOCK, now)).toBeUndefined();
	});
});

describe('the bar of one birth', () => {
	it('has no source before the on-call days', () => {
		expect(barSourceOf(onCall({ window: undefined }))).toBeUndefined();
		expect(barSegmentsOf(onCall({ window: undefined }), CLOCK, '2026-12-16')).toEqual([]);
	});

	it('skips a Doula with no days of her own', () => {
		const source = barSourceOf(onCall({ doulas: [{ staffId: 'lena', name: 'Lena', stretches: [], onCall: [], otherBirthsTonight: 0 }] }));

		expect(source?.doulas).toEqual([]);
	});

	it('draws a segment for each Doula, in the Client\'s hue where one hue is passed', () => {
		const segments = barSegmentsOf(onCall(), CLOCK, '2026-12-16', 'client-1');

		expect(segments.map((segment) => segment.holders.map((holder) => holder.name))).toEqual([['Priya Raman'], ['Bethany Kroll']]);
		expect(segments.every((segment) => segment.hueId === 'client-1')).toBe(true);
	});
});
