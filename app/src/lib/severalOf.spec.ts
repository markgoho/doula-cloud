import { describe, expect, it } from 'vitest';
import { severalOf, toggled } from './severalOf.js';

describe('several values in one part of an address', () => {
	it('reads them, and nothing from an empty one', () => {
		expect(severalOf('care,money')).toEqual(['care', 'money']);
		expect(severalOf('')).toEqual([]);
	});

	it('switches one on, and off again', () => {
		expect(toggled(['care'], 'money')).toEqual(['care', 'money']);
		expect(toggled(['care', 'money'], 'care')).toEqual(['money']);
	});
});
