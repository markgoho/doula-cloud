import { describe, expect, it } from 'vitest';
import { ownNpiCheckRows, savedNpiWords, type OwnNpiCheck } from './ownNpiCheck.js';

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

describe('savedNpiWords', () => {
	it('says that it was not checked where the registry gave no answer, and nothing more otherwise', () => {
		expect(savedNpiWords({})).toBeUndefined();
		expect(savedNpiWords({ npiStatus: 'active' })).toBeUndefined();
		expect(savedNpiWords({ npiStatus: 'unavailable' })).toBe('Saved. Not checked: no answer from the NPI Registry.');
	});
});
