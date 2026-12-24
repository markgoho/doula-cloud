import { describe, expect, it } from 'vitest';
import { namedDoulas } from './doulaNames.js';

describe('namedDoulas', () => {
	it.each([
		['puts the reader first as You', ['Priya Raman', 'Lena Vasquez'], ['a', 'b'], 'b', [{ id: 'b', name: 'You' }, { id: 'a', name: 'Priya Raman' }]],
		['keys a Doula with no id by name', ['Priya Raman'], undefined, undefined, [{ id: 'Priya Raman', name: 'Priya Raman' }]]
	] as const)('%s', (_case, names, ids, readerId, expected) => {
		expect(namedDoulas(names, ids, readerId)).toEqual(expected);
	});
});
