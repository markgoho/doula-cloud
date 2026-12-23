import { describe, expect, it } from 'vitest';
import type { ClientEditFields } from './client.js';
import { proposedChanges } from './proposedChanges.js';

function fields(partial: Partial<ClientEditFields> = {}): ClientEditFields {
	return {
		givenName: 'Sarah',
		familyName: 'Okafor',
		preferredName: '',
		email: 'sarah@example.com',
		phone: '',
		addressLine1: '12 Elm Street',
		addressLine2: '',
		addressLocality: 'Rochester',
		addressRegion: 'NY',
		addressPostalCode: '14607',
		dateOfBirth: '1988-02-09',
		fieldValues: {},
		...partial
	};
}

describe('proposedChanges', () => {
	it('has nothing to propose when the two sides already agree', () => {
		expect(proposedChanges(fields(), fields())).toEqual([]);
	});

	it('proposes a genuinely different value, naming what the survivor holds now', () => {
		const absorbed = fields({ phone: '555-0100', familyName: 'Okafor-Reid' });

		expect(proposedChanges(fields(), absorbed)).toEqual([
			{ label: 'Family name', before: 'Okafor', after: 'Okafor-Reid' },
			{ label: 'Phone number', before: 'Not answered', after: '555-0100' }
		]);
	});

	it("never proposes overwriting the survivor's value with a blank", () => {
		expect(proposedChanges(fields(), fields({ familyName: '', email: ' ' }))).toEqual([]);
	});

	it('does not read surrounding whitespace as a difference', () => {
		expect(proposedChanges(fields(), fields({ familyName: ' Okafor ' }))).toEqual([]);
	});
});
