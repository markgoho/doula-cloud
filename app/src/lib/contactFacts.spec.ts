import { describe, expect, it } from 'vitest';
import { contactFacts } from './contactFacts.js';

describe('contactFacts', () => {
	it('gives the email to write to and the phone to call, and leaves out what is missing', () => {
		expect(contactFacts({ email: 'dana@example.com', phone: '+15855550147' })).toEqual([
			{ label: 'Email', icon: 'envelope-simple', value: 'dana@example.com', href: 'mailto:dana@example.com' },
			{ label: 'Phone', icon: 'phone-call', value: '(585) 555-0147', href: 'tel:+15855550147' }
		]);
		expect(contactFacts({})).toEqual([]);
	});
});
