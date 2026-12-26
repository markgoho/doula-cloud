import { describe, expect, it } from 'vitest';
import { ADDED_HOURS_FIELD_IDS, addedPriceCents, askedHours, leftWithThese, addedCareWords } from './addedHours.js';
import type { Contract } from './contract.js';
import type { HoursBalance } from './hours.js';

const at = (hourlyCents: number, overnightHourlyCents?: number): Contract => ({
	engagementId: 'engagement-1',
	status: 'signed',
	prose: '',
	mergeFields: [],
	values: {},
	hasSignedPdf: true,
	canRemind: false,
	postpartumHours: { minutes: 60, hourlyCents, overnightHourlyCents, included: false }
});

const bought = (kind: HoursBalance['kind'], boughtMinutes: number): HoursBalance => ({ kind, boughtMinutes, usedMinutes: 0, leftMinutes: 0, overMinutes: 0 });

describe('addedCareWords', () => {
	it.each([
		[{ description: '5 more visits' }, '5 more visits'],
		[{ minutes: 600 }, '10 more hours'],
		[{ minutes: 60 }, '1 more hour'],
		[{ minutes: 600, overnightMinutes: 0 }, '10 more hours, daytime'],
		[{ minutes: 0, overnightMinutes: 480 }, '8 more hours overnight'],
		[{ minutes: 750, overnightMinutes: 60 }, '12.5 more hours, daytime, and 1 hour overnight']
	])('%j', (hours, words) => {
		expect(addedCareWords(hours)).toBe(words);
	});
});

describe('addedPriceCents', () => {
	it('is the difference between two totals, so two parts come to what one does', () => {
		const first = addedPriceCents({ minutes: 15 }, at(4501), [bought('any', 60)]);
		const second = addedPriceCents({ minutes: 15 }, at(4501), [bought('any', 75)]);

		expect([first, second]).toEqual([1125, 1126]);
		expect(addedPriceCents({ minutes: 30 }, at(4501), [bought('any', 60)])).toBe(first + second);
	});

	it('prices each kind at its own rate', () => {
		expect(addedPriceCents({ minutes: 60, overnightMinutes: 120 }, at(4500, 5500), [bought('daytime', 60)])).toBe(4500 + 11_000);
		expect(addedPriceCents({ overnightMinutes: 120 }, at(4500, 5500), [bought('daytime', 60)])).toBe(11_000);
		expect(addedPriceCents({ minutes: 60 }, { ...at(4500), postpartumHours: undefined }, [])).toBe(0);
	});
});

describe('leftWithThese', () => {
	const overnight: HoursBalance = { kind: 'overnight', boughtMinutes: 4800, usedMinutes: 2400, leftMinutes: 2400, overMinutes: 0 };
	const over: HoursBalance = { kind: 'daytime', boughtMinutes: 60, usedMinutes: 300, leftMinutes: 0, overMinutes: 240 };

	it('adds what is asked for to what is left, of the kinds asked for', () => {
		expect(leftWithThese({ overnightMinutes: 1440 }, [over, overnight])).toBe('Overnight: 64 hours left');
		expect(leftWithThese({}, [over, overnight])).toBe('');
	});

	it('takes the hours already over from what is asked for', () => {
		expect(leftWithThese({ minutes: 360 }, [over])).toBe('Daytime: 2 hours left');
		expect(leftWithThese({ minutes: 60 }, [over])).toBe('Daytime: 3 hours over');
	});
});

const askedOrRefused = (hours: string, overnightHours: string, hasOvernight: boolean) => {
	const asked = askedHours({ hours, overnightHours }, hasOvernight);
	return Array.isArray(asked) ? asked.map((error) => error.targetId) : asked;
};

describe('askedHours', () => {
	it.each([
		['10', '', false, { minutes: 600 }],
		['10', '8', true, { minutes: 600, overnightMinutes: 480 }],
		['', '8', true, { overnightMinutes: 480 }],
		['', '', false, [ADDED_HOURS_FIELD_IDS.minutes]],
		['0', '0', true, [ADDED_HOURS_FIELD_IDS.minutes]],
		['1.1', '8', true, [ADDED_HOURS_FIELD_IDS.minutes]],
		['', '1.1', true, [ADDED_HOURS_FIELD_IDS.overnightMinutes]],
		['x', 'x', true, [ADDED_HOURS_FIELD_IDS.minutes, ADDED_HOURS_FIELD_IDS.overnightMinutes]]
	])('%j daytime and %j overnight', (hours, overnightHours, hasOvernight, expected) => {
		expect(askedOrRefused(hours, overnightHours, hasOvernight)).toEqual(expected);
	});
});
