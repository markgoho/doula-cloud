import { describe, expect, it } from 'vitest';
import { sectionId, sectionOfHash, type SectionPrefixes } from './recordSectionAddress.js';

const IDS = ['care', 'details', 'activity'];
const PREFIXES: SectionPrefixes = [
	['visit-', 'care'],
	['who-', 'details']
];

describe('sectionId', () => {
	it('lowercases a heading and joins its words with dashes, trimming stray punctuation', () => {
		expect(sectionId('Practice questions')).toBe('practice-questions');
		expect(sectionId('  Erase data! ')).toBe('erase-data');
	});
});

describe('sectionOfHash', () => {
	it.each(IDS)('opens %s for its own id', (id) => {
		expect(sectionOfHash(`#${id}`, IDS, PREFIXES)).toBe(id);
	});

	it('opens the section its table maps a row prefix to', () => {
		expect(sectionOfHash('#visit-3f2a', IDS, PREFIXES)).toBe('care');
		expect(sectionOfHash('#who-millie-is', IDS, PREFIXES)).toBe('details');
	});

	it('reads a hash with or without its #', () => {
		expect(sectionOfHash('activity', IDS, PREFIXES)).toBe('activity');
	});

	it('is bare for no hash, an empty one and one the table does not name', () => {
		expect(sectionOfHash('', IDS, PREFIXES)).toBeUndefined();
		expect(sectionOfHash('#', IDS, PREFIXES)).toBeUndefined();
		expect(sectionOfHash('#nowhere', IDS, PREFIXES)).toBeUndefined();
		expect(sectionOfHash('#visit-3f2a', IDS, [])).toBeUndefined();
	});

	it('is bare for a section this reader does not have', () => {
		expect(sectionOfHash('#details', ['care'], PREFIXES)).toBeUndefined();
		expect(sectionOfHash('#who-millie-is', ['care'], PREFIXES)).toBeUndefined();
	});
});
