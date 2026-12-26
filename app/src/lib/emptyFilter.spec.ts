import { describe, expect, it } from 'vitest';
import { showAllLabel } from './emptyFilter.js';

describe('the way out of an empty filter', () => {
	it('names the list with nothing narrowing it as all of them', () => {
		expect(showAllLabel('Visits')).toBe('Show all Visits');
	});
});
