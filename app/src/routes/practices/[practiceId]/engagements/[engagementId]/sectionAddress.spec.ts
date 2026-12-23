import { describe, expect, it } from 'vitest';
import { sectionId, sectionOfHash } from './sectionAddress.js';

const IDS = ['on-call', 'birth-outcome', 'birth-plan', 'visits', 'messages', 'care-plan', 'contract', 'payer', 'invoices', 'claims', 'offers', 'doula-fees', 'activity', 'kind-of-care'];

describe('sectionId', () => {
	it.each([
		['On call', 'on-call'],
		['Birth outcome', 'birth-outcome'],
		['Birth Plan', 'birth-plan'],
		['Care Plan', 'care-plan'],
		['Doula fees', 'doula-fees'],
		['Kind of care', 'kind-of-care']
	])('turns %s into %s, as RecordDetail does', (heading, id) => {
		expect(sectionId(heading)).toBe(id);
	});
});

describe('sectionOfHash', () => {
	it.each(IDS)('opens %s for its own id', (id) => {
		expect(sectionOfHash(`#${id}`, IDS)).toBe(id);
	});

	it.each([
		['#visit-3f2a', 'visits'],
		['#add-visit', 'visits'],
		['#invoice-9b1c', 'invoices'],
		['#contract-earlier-77', 'contract'],
		['#void-request-12', 'contract'],
		['#payer-3f2a', 'payer'],
		['#claim-9b1c', 'claims'],
		['#birth-plan-c1-music', 'birth-plan'],
		['#details', 'kind-of-care']
	])('opens the section that holds the row %s', (hash, section) => {
		expect(sectionOfHash(hash, IDS)).toBe(section);
	});

	it('reads a hash with or without its #', () => {
		expect(sectionOfHash('messages', IDS)).toBe('messages');
	});

	it('is bare for no hash, an empty one and one the record does not draw', () => {
		expect(sectionOfHash('', IDS)).toBeUndefined();
		expect(sectionOfHash('#', IDS)).toBeUndefined();
		expect(sectionOfHash('#nowhere', IDS)).toBeUndefined();
	});

	it('is bare for a section this reader does not have', () => {
		expect(sectionOfHash('#offers', IDS.filter((id) => id !== 'offers'))).toBeUndefined();
		expect(sectionOfHash('#invoice-9b1c', ['visits'])).toBeUndefined();
	});
});
