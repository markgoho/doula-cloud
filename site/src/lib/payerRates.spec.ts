import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STATE_COPY, type StateCopy } from './medicaidFeeCopy.js';
import { joinFees } from './medicaidFeeStates.js';
import { codeOf, countLimit, medicaidPayer, PAYERS, pastRecheck, rateOn, type Payer, type RateService } from './payerRates.js';

const service: RateService = {
	id: 's',
	codes: ['T1032'],
	modifiers: [],
	unit: 'visit',
	limits: [],
	rates: [
		{ region: 'a', cents: 100, effectiveFrom: '2025-01-01', effectiveTo: '2025-12-31' },
		{ region: 'a', cents: 200, effectiveFrom: '2026-01-01' }
	]
};

describe('the payer rates file (ADR-0074, #3462)', () => {
	it('is the same bytes in site/ and in api/', () => {
		const siteCopy = readFileSync(new URL('payerRates.json', import.meta.url), 'utf8');
		const canonical = readFileSync(new URL('../../../api/internal/payerrates/rates.json', import.meta.url), 'utf8');

		expect(siteCopy.length).toBeGreaterThan(0);
		expect(siteCopy).toBe(canonical);
	});

	it('has every jurisdiction rechecked before its date has passed', () => {
		const today = new Date().toISOString().slice(0, 10);

		expect(pastRecheck(today)).toEqual([]);
	});

	it('lists the payers whose recheckBy is before a date', () => {
		expect(pastRecheck('9999-01-01')).toHaveLength(PAYERS.length);
	});

	it('answers a date of service with the row in force, and keeps the superseded one', () => {
		expect(rateOn(service, 'a', '2025-06-01')).toBe(100);
		expect(rateOn(service, 'a', '2025-12-31')).toBe(100);
		expect(rateOn(service, 'a', '2026-01-01')).toBe(200);
		expect(rateOn(service, 'a', '2024-12-31')).toBeUndefined();
		expect(rateOn(service, 'b', '2026-01-01')).toBeUndefined();
		const colorado = medicaidPayer('CO')?.services.find((candidate) => candidate.id === 'birth');
		expect(rateOn(colorado!, 'all', '2026-06-30')).toBe(91_440);
		expect(rateOn(colorado!, 'all', '2026-07-01')).toBe(88_200);
	});

	it('says a code the way a person does', () => {
		expect(codeOf({ codes: [], modifiers: [] })).toBeUndefined();
		expect(codeOf({ codes: ['T1032'], modifiers: [] })).toBe('T1032');
		expect(codeOf({ codes: ['99199'], modifiers: ['HD', 'U8'] })).toBe('99199 HD U8');
		expect(codeOf({ codes: ['59409', '59514'], modifiers: ['HD'] })).toBe('59409 or 59514 with HD');
		expect(codeOf({ codes: ['59409', '59514', '59612', '59620'], modifiers: [] })).toBe('59409, 59514, 59612 or 59620');
	});

	it('reads a count limit when the file has one', () => {
		expect(countLimit({ limits: [] })).toBeUndefined();
		expect(countLimit({ limits: [{ kind: 'count', max: 8, per: 'pregnancy' }] })).toBe(8);
		expect(countLimit({ limits: [{ kind: 'minimum-minutes', min: 30 }] })).toBeUndefined();
		expect(
			countLimit({
				limits: [
					{ kind: 'minimum-minutes', min: 30 },
					{ kind: 'count', max: 8, per: 'pregnancy' }
				]
			})
		).toBe(8);
		expect(countLimit({ limits: [{ kind: 'count', max: 36, per: 'months', length: 12 }] })).toBe(36);
		expect(countLimit({ limits: [{ kind: 'count', max: 8, per: 'day' }] })).toBeUndefined();
	});

	it('finds a Medicaid payer by jurisdiction', () => {
		expect(medicaidPayer('NY')?.name).toBe('New York Medicaid');
		expect(medicaidPayer('ZZ')).toBeUndefined();
	});
});

const payer: Payer = {
	id: 'medicaid-xx',
	name: 'Xx Medicaid',
	kind: 'medicaid',
	jurisdiction: 'XX',
	status: 'fee-schedule',
	regions: ['a', 'b'],
	services: [{ ...service, id: 'visit' }],
	pools: [{ id: 'shared-cap', serviceIds: ['visit'], max: 4, per: 'pregnancy' }],
	sources: [{ url: 'https://example.gov/x?y=1', title: 'Schedule', checked: '2026-12-12' }],
	checkedOn: '2026-12-12',
	recheckBy: '2027-12-12'
};

const copy: StateCopy = {
	code: 'XX',
	intro: ['Intro.'],
	regions: [{ id: 'a', label: 'A' }],
	services: { visit: { label: 'Visit', unit: 'visit', units: 'visits' } },
	poolUnits: 'visits'
};

describe('a state page joined from the rates file and its own copy', () => {
	it('takes facts from the file and sentences from the copy', () => {
		const fees = joinFees(copy, payer, '2026-06-01');

		expect(fees.services).toEqual([{ id: 'visit', label: 'Visit', unit: 'visit', units: 'visits', code: 'T1032', max: undefined, cents: { a: 200 } }]);
		expect(fees.pools).toEqual([{ ids: ['visit'], max: 4, units: 'visits' }]);
		expect(fees.sources).toEqual([
			{ url: 'https://example.gov/x?y=1&utm_source=doula.cloud&utm_medium=referral', title: 'Schedule', checked: '2026-12-12' }
		]);
		expect(fees.updated).toBe('2026-12-12');
	});

	it('leaves a cap in dollars out of the counts', () => {
		const capped: Payer = { ...payer, pools: [{ id: 'dollar-cap', serviceIds: ['visit'], maxCents: 80_000, per: 'pregnancy' }] };

		expect(joinFees(copy, capped, '2026-06-01').pools).toBeUndefined();
	});

	it('counts a shared cap in the words of its first service where the state has none of its own', () => {
		const { poolUnits: _, ...plain } = { ...copy, services: { visit: { label: 'Visit', unit: 'unit', units: 'units' } } };

		expect(joinFees(plain, payer, '2026-06-01').pools).toEqual([{ ids: ['visit'], max: 4, units: 'units' }]);
	});

	it('leaves out a region with no rate in force, and has no pool when the file names none', () => {
		const fees = joinFees(copy, { ...payer, pools: [] }, '2024-06-01');

		expect(fees.services[0]?.cents).toEqual({});
		expect(fees.pools).toBeUndefined();
	});

	it('refuses a state that is not in the rates file', () => {
		expect(() => joinFees(copy, undefined, '2026-06-01')).toThrow('XX is not in the rates file');
	});

	it('refuses a copy and a file that name different services', () => {
		expect(() => joinFees({ ...copy, services: undefined }, payer, '2026-06-01')).toThrow('lists  and the rates file visit');
	});

	it('refuses a service the copy names and the file does not', () => {
		expect(() => joinFees(copy, { ...payer, services: [{ ...service, id: 'other' }] }, '2026-06-01')).toThrow('lists visit and the rates file other');
	});

	it('has copy for every state in the file that is a Medicaid payer', () => {
		const withCopy = new Set(STATE_COPY.map((state) => state.code));
		const medicaid = PAYERS.filter((candidate) => candidate.kind === 'medicaid').map((candidate) => candidate.jurisdiction);

		expect(medicaid.toSorted((a, b) => a!.localeCompare(b!))).toEqual([...withCopy].toSorted((a, b) => a.localeCompare(b)));
	});
});
