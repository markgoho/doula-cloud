import { describe, expect, it } from 'vitest';
import cases from '../../../api/internal/practicetimezone/testdata/oncalldays.json';
import { gapDays, onCallClockOf, onCallDayOf } from './onCallClock.js';

const clock = { timeZone: 'America/New_York', changesAt: '08:00' };

describe('which on-call day it is', () => {
	it.each(cases)('$name', ({ zone, changesAt, at, day }) => {
		expect(onCallDayOf(new Date(at), { timeZone: zone, changesAt })).toBe(day);
	});

	it('reads the zone and the changeover from the Practice session', () => {
		expect(onCallClockOf({ timezone: 'America/New_York', onCallChangesAt: '08:00' })).toEqual(clock);
	});
});

describe('the on-call days a time away touches', () => {
	it('is one night for a time inside it, and the next day only past the changeover', () => {
		const startsAt = '2026-12-17T03:00:00Z';
		expect(gapDays({ startsAt, endsAt: '2026-12-17T13:00:00Z' }, clock)).toEqual({ start: '2026-12-16', end: '2026-12-16' });
		expect(gapDays({ startsAt, endsAt: '2026-12-17T13:01:00Z' }, clock)).toEqual({ start: '2026-12-16', end: '2026-12-17' });
	});
});
