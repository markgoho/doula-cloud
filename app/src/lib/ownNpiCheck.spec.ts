import { describe, expect, it } from 'vitest';
import { ownNpiCheckRows, savedNpiOutcome, type OwnNpiCheck } from './ownNpiCheck.js';

const check: OwnNpiCheck = {
	id: 'check-1',
	npi: '1234567893',
	name: 'Maya Chen',
	status: 'active',
	nameDiffers: true,
	kindDiffers: false,
	registryName: 'DANA PRUITT',
	registryKind: 'NPI-1'
};

describe('ownNpiCheckRows', () => {
	it('puts both names side by side where they differ', () => {
		expect(ownNpiCheckRows(check)).toEqual([
			{ label: 'NPI Registry name', value: 'DANA PRUITT' },
			{ label: 'Your name', value: 'Maya Chen' }
		]);
		expect(ownNpiCheckRows({ ...check, registryName: '' })[0]).toEqual({ label: 'NPI Registry name', value: 'None' });
	});

	it('says what kind of entry it is where only the kind differs', () => {
		expect(ownNpiCheckRows({ ...check, nameDiffers: false, kindDiffers: true, registryKind: 'NPI-2' })).toEqual([
			{ label: 'NPI Registry kind', value: 'Organization' }
		]);
	});
});

describe('savedNpiOutcome', () => {
	it('says what is kept, and that it was not checked where the registry gave no answer', () => {
		expect(savedNpiOutcome({ npi: '' })).toBe('Your NPI is not given.');
		expect(savedNpiOutcome({ npi: '1234567893', npiStatus: 'active' })).toBe('Your NPI is 1234567893.');
		expect(savedNpiOutcome({ npi: '1234567893', npiStatus: 'unavailable' })).toBe(
			'Your NPI is 1234567893. Not checked: no answer from the NPI Registry.'
		);
	});
});
