import { describe, expect, it } from 'vitest';
import { trackedBill } from '../routes/doula-legislation/fixture.js';
import { params as parameters } from '../params.js';
import { jurisdictions } from './legislation.js';
import {
	billsToShow,
	checkStates,
	clampCount,
	clampCounts,
	formatCents,
	hasCalculator,
	isPaying,
	legislatorNote,
	lineCents,
	maximumCents,
	isAboutMedicaid,
	overflowingPool,
	statePage,
	statePath,
	totalCents,
	type FeeService,
	type StateFees
} from './medicaidFees.js';
import { STATE_FEES } from './medicaidFeeStates.js';

const visit: FeeService = { id: 'visit', label: 'Visit', unit: 'visit', units: 'visits', max: 8, cents: { a: 1000, b: 900 } };
const later: FeeService = { id: 'later', label: 'Later', unit: 'visit', units: 'visits', max: 8, cents: { a: 2000, b: 1800 } };
const birth: FeeService = { id: 'birth', label: 'Birth', unit: 'birth', units: 'births', max: 1, cents: { a: 50_000, b: 40_000 } };
const aside: FeeService = { id: 'aside', label: 'Aside', unit: 'visit', units: 'visits', isCounted: false, cents: { a: 99_999, b: 99_999 } };

const fees: StateFees = {
	code: 'NJ',
	status: 'fee-schedule',
	intro: [],
	regions: [
		{ id: 'a', label: 'A' },
		{ id: 'b', label: 'B' }
	],
	services: [visit, birth],
	sources: [{ url: 'https://example.gov/', title: 'Schedule', checked: '2026-12-12' }],
	updated: '2026-12-12'
};

const pooled: StateFees = { ...fees, services: [visit, later, birth, aside], pools: [{ ids: ['visit', 'later'], max: 8, units: 'visits' }] };

describe('the fee arithmetic (#3326)', () => {
	it('clamps a count to a whole number from 0 to the cap, and leaves an uncapped count alone', () => {
		expect(clampCount(visit, 3.7)).toBe(3);
		expect(clampCount(visit, -2)).toBe(0);
		expect(clampCount(visit, 12)).toBe(8);
		expect(clampCount(visit, NaN)).toBe(0);
		expect(clampCount({ ...visit, max: undefined }, 40)).toBe(40);
	});

	it('totals each counted service at the rate for its region', () => {
		expect(lineCents(visit, 'b', 3)).toBe(2700);
		expect(lineCents(visit, 'missing', 3)).toBe(0);
		expect(totalCents(fees, 'a', { visit: 2, birth: 1 })).toBe(52_000);
		expect(totalCents(fees, 'a', {})).toBe(0);
		expect(totalCents(pooled, 'a', { aside: 3 })).toBe(0);
	});

	it('holds a shared cap in table order, and says which pool a count goes over', () => {
		expect(clampCounts(pooled, { visit: 5, later: 6 })).toEqual({ visit: 5, later: 3, birth: 0 });
		expect(overflowingPool(pooled, { visit: 5, later: 6 })?.max).toBe(8);
		expect(overflowingPool(pooled, { visit: 5, later: NaN })).toBeUndefined();
		expect(overflowingPool(fees, { visit: 50 })).toBeUndefined();
		expect(overflowingPool(pooled, { visit: 50, later: 0 })).toBeUndefined();
	});

	it('gives the most one pregnancy pays, filling a pool with its best-paid service first', () => {
		expect(maximumCents(fees, 'a')).toBe(58_000);
		expect(maximumCents(pooled, 'a')).toBe(66_000);
		expect(maximumCents({ ...fees, services: [{ ...visit, max: undefined }] }, 'a')).toBeUndefined();
		expect(maximumCents({ ...fees, services: [] }, 'a')).toBeUndefined();
	});

	it('formats cents as dollars', () => {
		expect(formatCents(134_996)).toBe('$1,349.96');
	});
});

describe('the states (#3326)', () => {
	it('lists every state and DC once, New York at its old figures, at the legislation slug', () => {
		expect(STATE_FEES).toHaveLength(51);
		const newYork = STATE_FEES.find((state) => state.code === 'NY');
		expect(newYork?.services.map((service) => service.cents)).toEqual([
			{ nyc: 9375, 'rest-of-state': 8437 },
			{ nyc: 75_000, 'rest-of-state': 67_500 }
		]);
		expect(newYork?.maximumLabel).toBe('Most you can bill for one pregnancy (8 visits and the birth)');
		expect(statePath('NY')).toBe('/tools/medicaid-doula-fees/new-york');
		expect(statePath('DC')).toBe('/tools/medicaid-doula-fees/district-of-columbia');
	});

	it('routes a state to the calculator only when its page has one', () => {
		for (const state of STATE_FEES) {
			expect(parameters.calculator['~standard'].validate(statePath(state.code).split('/').at(-1)).issues === undefined).toBe(hasCalculator(state));
		}
		expect(hasCalculator({ ...fees, hasCalculator: false })).toBe(false);
	});

	it('refuses a state it cannot print', () => {
		expect(() => checkStates([{ ...fees, code: 'ZZ' }], ['new-jersey'])).toThrow('ZZ is not a state');
		expect(() => checkStates([fees, fees], ['new-jersey'])).toThrow('listed twice');
		expect(() => checkStates([{ ...fees, sources: [] }], ['new-jersey'])).toThrow('names no source');
		expect(() => checkStates([{ ...fees, services: [] }], ['new-jersey'])).toThrow('no service');
		expect(() => checkStates([{ ...fees, services: [{ ...visit, cents: { a: 1 } }] }], ['new-jersey'])).toThrow('no rate for b');
		expect(() => checkStates([{ ...fees, pools: [{ ids: ['nope'], max: 1, units: 'visits' }] }], ['new-jersey'])).toThrow('pools nope');
		expect(() => checkStates([{ ...fees, maximumLabel: 'Most', services: [{ ...visit, max: undefined }] }], ['new-jersey'])).toThrow('uncapped');
		expect(() => checkStates([fees], [])).toThrow('the states with a calculator are new-jersey');
		expect(() => checkStates([{ ...fees, hasCalculator: false }], ['new-jersey'])).toThrow('the calculator route lists new-jersey');
		expect(
			checkStates(
				[
					{ ...fees, code: 'WY' },
					{ ...fees, status: 'unconfirmed', sources: [], services: [] }
				],
				['wyoming']
			).map((state) => state.code)
		).toEqual(['NJ', 'WY']);
	});

	it('titles and describes a page by where the state stands', () => {
		const pages = (['fee-schedule', 'covered', 'not-yet-live', 'no-benefit', 'unconfirmed'] as const).map((status) => statePage({ ...fees, status }));
		expect(pages.map((page) => page.title)).toEqual([
			'How much New Jersey Medicaid pays a doula',
			'How New Jersey Medicaid pays a doula',
			'When New Jersey Medicaid starts paying doulas',
			'Does New Jersey Medicaid pay for a doula?',
			'Does New Jersey Medicaid pay for a doula?'
		]);
		expect(pages.map((page) => page.description.split(',', 1)[0])).toEqual([
			'What New Jersey Medicaid pays a doula',
			'How New Jersey Medicaid pays a doula',
			'When New Jersey Medicaid starts paying doulas',
			'Whether New Jersey Medicaid pays for doula care',
			'Whether New Jersey Medicaid pays for doula care'
		]);
		expect(pages[3]?.description).toContain('who to write to');
		expect(pages[4]?.description).not.toContain('who to write to');
		expect(statePage(fees).description).toContain('with a calculator');
		expect(statePage({ ...fees, hasCalculator: false }).description).not.toContain('calculator');
		expect(pages[3]?.related).toEqual(['/tools/medicaid-doula-fees', '/doula-legislation/new-jersey']);
		expect(isPaying('covered')).toBe(true);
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
	});

	it('knows a bill that names Medicaid by its own program names too', () => {
		expect(isAboutMedicaid({ title: 'Medi-Cal: doula services', description: '' })).toBe(true);
		expect(isAboutMedicaid({ title: 'Doula workforce', description: 'medical assistance program' })).toBe(true);
		expect(isAboutMedicaid({ title: 'Doula workforce', description: '' })).toBe(false);
	});

	it('counts the paying states, and DC apart', () => {
		expect(legislatorNote('WY', ['NY', 'NJ', 'DC'])).toContain('Wyoming Medicaid pay for doula care. Medicaid in 2 states and DC already');
		expect(legislatorNote('WY', ['NY'])).toContain('Medicaid in 1 state already');
	});
});
