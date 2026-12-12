import { describe, expect, it } from 'vitest';
import { fixtureSnapshot, trackedBill } from '../routes/doula-legislation/fixture.js';
import { jurisdictions } from './legislation.js';
import {
	billsToShow,
	checkStates,
	clampCount,
	formatCents,
	isPaying,
	legislatorNote,
	lineCents,
	maximumCents,
	namesMedicaid,
	statePage,
	statePath,
	totalCents,
	type FeeService,
	type StateFees
} from './medicaidFees.js';
import { STATE_FEES } from './medicaidFeeStates.js';

const visit: FeeService = { id: 'visit', label: 'Visit', unit: 'visit', units: 'visits', max: 8, cents: { a: 1000, b: 900 } };
const birth: FeeService = { id: 'birth', label: 'Birth', unit: 'birth', units: 'births', max: 1, cents: { a: 50_000, b: 40_000 } };

const fees: StateFees = {
	code: 'NJ',
	status: 'fee-schedule',
	intro: [],
	regions: [
		{ id: 'a', label: 'A' },
		{ id: 'b', label: 'B' }
	],
	services: [visit, birth],
	sources: [],
	updated: '2026-12-12'
};

describe('the fee arithmetic (#3326)', () => {
	it('clamps a count to a whole number from 0 to the cap, and leaves an uncapped count alone', () => {
		expect(clampCount(visit, 3.7)).toBe(3);
		expect(clampCount(visit, -2)).toBe(0);
		expect(clampCount(visit, 12)).toBe(8);
		expect(clampCount(visit, Number.NaN)).toBe(0);
		expect(clampCount({ ...visit, max: undefined }, 40)).toBe(40);
	});

	it('totals each service at the rate for its region', () => {
		expect(lineCents(visit, 'b', 3)).toBe(2700);
		expect(lineCents(visit, 'missing', 3)).toBe(0);
		expect(totalCents(fees, 'a', { visit: 2, birth: 1 })).toBe(52_000);
		expect(totalCents(fees, 'a', {})).toBe(0);
	});

	it('gives the most one pregnancy pays only when every service has a cap', () => {
		expect(maximumCents(fees, 'a')).toBe(58_000);
		expect(maximumCents({ ...fees, services: [{ ...visit, max: undefined }] }, 'a')).toBeUndefined();
		expect(maximumCents({ ...fees, services: [] }, 'a')).toBeUndefined();
	});

	it('formats cents as dollars', () => {
		expect(formatCents(134_996)).toBe('$1,349.96');
	});
});

describe('the states (#3326)', () => {
	it('lists New York at its old figures, at the legislation slug', () => {
		const newYork = STATE_FEES.find((state) => state.code === 'NY');
		expect(newYork?.services.map((service) => service.cents)).toEqual([
			{ nyc: 9375, 'rest-of-state': 8437 },
			{ nyc: 75_000, 'rest-of-state': 67_500 }
		]);
		expect(statePath('NY')).toBe('/tools/medicaid-doula-fees/new-york');
		expect(statePath('DC')).toBe('/tools/medicaid-doula-fees/district-of-columbia');
	});

	it('refuses a state it cannot print', () => {
		expect(() => checkStates([{ ...fees, code: 'ZZ' }])).toThrow('ZZ is not a state');
		expect(() => checkStates([fees, fees])).toThrow('listed twice');
		expect(() => checkStates([{ ...fees, services: [] }])).toThrow('no service');
		expect(() => checkStates([{ ...fees, services: [{ ...visit, cents: { a: 1 } }] }])).toThrow('no rate for b');
		expect(checkStates([{ ...fees, code: 'WY' }, fees]).map((state) => state.code)).toEqual(['NJ', 'WY']);
	});

	it('titles a page by where the state stands', () => {
		const titles = (['fee-schedule', 'managed-care', 'not-yet-live', 'no-benefit'] as const).map(
			(status) => statePage({ ...fees, status }).title
		);
		expect(titles).toEqual([
			'How much New Jersey Medicaid pays a doula',
			'How New Jersey Medicaid pays a doula',
			'When New Jersey Medicaid starts paying doulas',
			'Does New Jersey Medicaid pay for a doula?'
		]);
		expect(statePage({ ...fees, status: 'managed-care' }).description).toContain('through its health plans');
		expect(statePage({ ...fees, status: 'no-benefit' }).related).toEqual([
			'/tools/medicaid-doula-fees',
			'/doula-legislation/new-jersey'
		]);
		expect(isPaying('managed-care')).toBe(true);
		expect(isPaying('not-yet-live')).toBe(false);
	});
});

describe('bills and the note (#3326)', () => {
	it('shows the open bills of a state, then its laws, the ones naming Medicaid first', () => {
		const [place] = jurisdictions(
			[
				trackedBill({ id: 1, title: 'Doula certification.', description: 'Doula certification.' }),
				trackedBill({ id: 2, title: 'Medicaid coverage of doula services.', description: 'Doula care.' }),
				trackedBill({ id: 3, stage: 'law', final: true }),
				trackedBill({ id: 4, stage: 'failed', final: true })
			],
			{}
		);
		expect(billsToShow(place).map((bill) => bill.id)).toEqual([2, 1, 3]);
		expect(billsToShow(place, 1).map((bill) => bill.id)).toEqual([2]);
		expect(billsToShow(undefined)).toEqual([]);
		expect(jurisdictions(fixtureSnapshot.bills, {}).length).toBeGreaterThan(0);
	});

	it('knows a bill that names Medicaid by its own program names too', () => {
		expect(namesMedicaid({ title: 'Medi-Cal: doula services', description: '' })).toBe(true);
		expect(namesMedicaid({ title: 'Doula workforce', description: 'medical assistance program' })).toBe(true);
		expect(namesMedicaid({ title: 'Doula workforce', description: '' })).toBe(false);
	});

	it('counts the paying states, and DC apart', () => {
		expect(legislatorNote('WY', ['NY', 'NJ', 'DC'])).toContain('Wyoming Medicaid pay for doula care. Medicaid in 2 states and DC already');
		expect(legislatorNote('WY', ['NY'])).toContain('Medicaid in 1 state already');
	});
});
