import { describe, expect, it } from 'vitest';
import { actorWords } from './actorWords.js';

describe('actorWords', () => {
	it('says You when the reader did it', () => {
		expect(actorWords('Renata Alvarez', 'staff-1', 'staff-1')).toBe('You');
	});

	it('keeps the name for anyone else', () => {
		expect(actorWords('Priya Raman', 'staff-2', 'staff-1')).toBe('Priya Raman');
	});

	it('keeps the name while the reader is not known', () => {
		expect(actorWords('Renata Alvarez', 'staff-1', undefined)).toBe('Renata Alvarez');
		expect(actorWords('Renata Alvarez', 'staff-1', '')).toBe('Renata Alvarez');
	});

	it('keeps the name when the act has no Staff id, even for an unknown reader', () => {
		expect(actorWords('DoulaCloud', undefined, '')).toBe('DoulaCloud');
		expect(actorWords('DoulaCloud', '', '')).toBe('DoulaCloud');
	});
});
