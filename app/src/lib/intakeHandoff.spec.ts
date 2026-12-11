import { describe, expect, it } from 'vitest';
import { handOffRequestToIntake, handOffToIntake, takeIntakeHandoff, takeIntakeRequest } from './intakeHandoff.js';

const fields = { name: 'Ada', dateOfBirth: '1815-12-10', email: 'ada@example.com', phone: '555-0100' };

describe('the search-to-intake hand-off (#1829)', () => {
	it('gives the door what the search typed, once', () => {
		handOffToIntake('practice-1', fields);

		expect(takeIntakeHandoff('practice-1')).toEqual(fields);
		expect(takeIntakeHandoff('practice-1')).toBeUndefined();
	});

	it('gives nothing to a door at another Practice, and is gone afterwards', () => {
		handOffToIntake('practice-1', fields);

		expect(takeIntakeHandoff('practice-2')).toBeUndefined();
		expect(takeIntakeHandoff('practice-1')).toBeUndefined();
	});
});

describe('the request hand-off (#3177)', () => {
	it('names the request once, for its own Practice', () => {
		handOffRequestToIntake('practice-1', 'request-1');

		expect(takeIntakeRequest('practice-2')).toBeUndefined();
		handOffRequestToIntake('practice-1', 'request-1');
		expect(takeIntakeRequest('practice-1')).toBe('request-1');
		expect(takeIntakeRequest('practice-1')).toBeUndefined();
	});
});
