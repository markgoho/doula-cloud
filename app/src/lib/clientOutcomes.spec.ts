import { describe, expect, it } from 'vitest';
import { doulaAdded, factsSaved, joinList, requestSent } from './clientOutcomes.js';

describe('joinList', () => {
	it.each([
		[[], ''],
		[['phone number'], 'phone number'],
		[['address', 'email address'], 'address and email address'],
		[['date of birth', 'email address', 'address'], 'date of birth, email address and address']
	])('says %j as one list', (words, said) => {
		expect(joinList(words)).toBe(said);
	});
});

describe('factsSaved', () => {
	it('names one fact', () => {
		expect(factsSaved(['phone'])).toBe('Phone number saved.');
		expect(factsSaved(['answers'])).toBe('Answers saved.');
		expect(factsSaved(['preferredName'])).toBe('Preferred name saved.');
	});

	it('names each name apart, in the order Activity lists them', () => {
		expect(factsSaved(['preferredName', 'givenName'])).toBe('Given name and preferred name saved.');
		expect(factsSaved(['familyName'])).toBe('Family name saved.');
	});

	it('names two facts', () => {
		expect(factsSaved(['email', 'dateOfBirth'])).toBe('Date of birth and email address saved.');
	});

	it('names three facts, in the order a record lists them', () => {
		expect(factsSaved(['address', 'email', 'dateOfBirth'])).toBe('Date of birth, email address and address saved.');
	});

	it('names a fact once', () => {
		expect(factsSaved(['phone', 'phone'])).toBe('Phone number saved.');
	});

	it('says nothing for no fact', () => {
		expect(factsSaved([])).toBeUndefined();
		expect(factsSaved([], [])).toBeUndefined();
	});

	it('says a fact left blank was removed, apart from the facts saved', () => {
		expect(factsSaved([], ['preferredName'])).toBe('Preferred name removed.');
		expect(factsSaved(['givenName'], ['preferredName', 'familyName'])).toBe(
			'Given name saved. Family name and preferred name removed.'
		);
	});
});

describe('requestSent', () => {
	it('says the request is waiting, by the kind of work', () => {
		expect(requestSent('birth')).toBe('Your request to add birth care is waiting for approval.');
		expect(requestSent('postpartum')).toBe('Your request to add postpartum care is waiting for approval.');
	});
});

describe('doulaAdded', () => {
	it('names the Doula, or the reader where the reader is the one added', () => {
		expect(doulaAdded('Casey', 'Priya Raman')).toBe("Priya Raman is one of Casey's Doulas.");
		expect(doulaAdded('Casey')).toBe("You're one of Casey's Doulas.");
	});
});
