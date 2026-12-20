import { defined } from '#testing/defined.js';
import { describe, expect, it } from 'vitest';
import { RefusalError } from '#lib/formErrors.js';
import { refusedSave } from './refusedSave.js';

const phoneFallback = 'We could not save the phone number. Try again.';
const phoneOffline = 'We could not save the phone number. Check your connection, then press Save again.';

describe('refusedSave', () => {
	it('keeps a sentence the BFF wrote for a person, on the field', () => {
		const result = refusedSave('phone', 'intake-phone')(new RefusalError('That phone number is not one we can use.', undefined, 400));

		expect(result).toEqual([{ message: 'That phone number is not one we can use.', targetId: 'intake-phone' }]);
	});

	it.each([
		['a raw JSON body', new RefusalError('{"error":"bad"}', undefined, 400)],
		['a raw JSON array', new RefusalError('[1]', undefined, 400)],
		['an empty body', new RefusalError(' ', undefined, 400)],
		['a server fault', new RefusalError('Something broke', undefined, 500)],
		['a refusal with no status', new RefusalError('Something broke')]
	])('says what to do instead of %s', (_, refusal) => {
		expect(refusedSave('phone', 'intake-phone')(refusal)).toEqual([{ message: phoneFallback, targetId: 'intake-phone' }]);
	});

	it('talks about the connection only when the request never got a response', () => {
		expect(refusedSave('phone', 'intake-phone')(new TypeError('Failed to fetch'))).toEqual([
			{ message: phoneOffline, targetId: 'intake-phone' }
		]);
	});

	it('names the question it was saving', () => {
		const entry = defined((refusedSave('date-of-birth')(new TypeError('Failed to fetch')) as { message: string; targetId?: string }[])[0]);

		expect(entry.message).toBe('We could not save the date of birth. Check your connection, then press Save again.');
		expect(entry.targetId).toBeUndefined();
		expect((refusedSave('sections/2')(new TypeError('x')) as { message: string }[])[0]?.message).toContain('the answers');
	});

	it('passes an array of refusals through', () => {
		const entries = [{ message: 'Enter a given name' }];

		expect(refusedSave('name')(entries)).toBe(entries);
	});
});
