import { describe, expect, it } from 'vitest';
import { billingSetupValue } from './billingSetup.js';

describe('billingSetupValue', () => {
	it.each([
		[{ accepted: false, consentWithdrawn: false }, 'Not set up'],
		[{ accepted: true, consentWithdrawn: false }, 'Agreement accepted'],
		[{ accepted: true, consentWithdrawn: true }, 'Agreement accepted, signing consent withdrawn']
	])('says %j as %s', (agreement, text) => {
		expect(billingSetupValue(agreement)).toBe(text);
	});
});
