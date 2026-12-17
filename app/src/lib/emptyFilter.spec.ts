import { describe, expect, it } from 'vitest';
import { showAllLabel, showFilterLabel } from './emptyFilter.js';

describe('the way out of an empty filter', () => {
	it('is built from the label of the filter it goes to', () => {
		expect(showFilterLabel('Current', 'Clients')).toBe('Show current Clients');
		expect(showFilterLabel('Next 30 days')).toBe('Show next 30 days');
	});

	it('names the list with nothing narrowing it as all of them', () => {
		expect(showAllLabel('Visits')).toBe('Show all Visits');
	});
});
