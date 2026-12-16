import { describe, expect, it } from 'vitest';
import { isReadableEmail, isReadablePhone } from './contactDetails';

// The same cases as api/internal/contact/contact_test.go, so the two rules stay one.
describe('isReadablePhone (#3618)', () => {
	it.each(['585 555 0144', '(585) 555-0144', '15855550144', '+44 20 7946 0958', '+12345678'])('reads %s', (phone) => {
		expect(isReadablePhone(phone)).toBe(true);
	});

	it.each(['', '555-0100', '585 555 0144 ext 3', '+1234567', '25855550144', 'call me'])('refuses "%s"', (phone) => {
		expect(isReadablePhone(phone)).toBe(false);
	});
});

describe('isReadableEmail (#3618)', () => {
	it.each(['name@example.com', 'a.b+c@mail.example.org'])('reads %s', (email) => {
		expect(isReadableEmail(email)).toBe(true);
	});

	it.each([
		'',
		'sarah@',
		'sarah',
		'@example.com',
		'sarah@example',
		'sarah@.example.com',
		'sarah@example.com.',
		'Sarah <sarah@example.com>',
		'a b@example.com',
		'sarah@example.com,b@example.com',
		'sarah\u{0}@example.com',
		'"a"@example.com'
	])('refuses "%s"', (email) => {
		expect(isReadableEmail(email)).toBe(false);
	});
});
