import { describe, expect, it } from 'vitest';
import { FORMER_COLLEAGUE, firstName, fullName, nameAtStart, staffFirstName } from './personName.js';

describe('firstName', () => {
	it('reads the preferred name when there is one', () => {
		expect(firstName({ givenName: 'Rebecca', preferredName: 'Bex', familyName: 'Okafor' })).toBe('Bex');
	});

	it('falls back to the given name when there is no preferred name', () => {
		expect(firstName({ givenName: 'Amara', preferredName: '', familyName: 'Okafor' })).toBe('Amara');
	});
});

describe('fullName', () => {
	it('puts the family name after a preferred name', () => {
		expect(fullName({ givenName: 'Rebecca', preferredName: 'Bex', familyName: 'Okafor' })).toBe('Bex Okafor');
	});

	it('puts the family name after the given name when there is no preferred name', () => {
		expect(fullName({ givenName: 'Amara', preferredName: undefined, familyName: 'Okafor' })).toBe('Amara Okafor');
	});

	it('is the first name alone when there is no family name', () => {
		expect(fullName({ givenName: 'Amara' })).toBe('Amara');
	});
});

describe('a Staff member who has deleted the login', () => {
	it('starts a line with a capital, and leaves every other name as it is written', () => {
		expect(nameAtStart(FORMER_COLLEAGUE)).toBe('A former colleague');
		expect(nameAtStart('de la Cruz')).toBe('de la Cruz');
	});

	it('is never cut to one word', () => {
		expect(staffFirstName(FORMER_COLLEAGUE)).toBe('a former colleague');
		expect(staffFirstName('Priya Raman')).toBe('Priya');
	});
});
