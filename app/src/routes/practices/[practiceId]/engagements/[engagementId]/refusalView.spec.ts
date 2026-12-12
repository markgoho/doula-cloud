import { describe, expect, it, vi } from 'vitest';
import { CONNECTION_PROBLEM, RefusalError } from '#lib/formErrors.js';
import { refusalView, refusingFetcher } from './refusalView.js';

const fieldIds = { staffId: 'who', scheduledAt: 'when' };

describe('refusalView', () => {
	it('is one forbidden message, and no summary, for a 403', () => {
		const view = refusalView(new RefusalError('Only an Owner can do that.', { staffId: 'x' }, 403), fieldIds);

		expect(view).toEqual({ forbidden: 'Only an Owner can do that.', errors: [] });
	});

	it('names each field the BFF named, in the order the form asks them', () => {
		const view = refusalView(
			new RefusalError('Check what you entered.', { scheduledAt: 'Enter a day', staffId: 'Pick a Doula' }, 400),
			fieldIds
		);

		expect(view.errors).toEqual([
			{ message: 'Pick a Doula', targetId: 'who' },
			{ message: 'Enter a day', targetId: 'when' }
		]);
	});

	it("aims the BFF's own message at the first field when it names none", () => {
		expect(refusalView(new RefusalError('Not allowed.', undefined, 400), fieldIds).errors).toEqual([
			{ message: 'Not allowed.', targetId: 'who' }
		]);
	});

	it('aims a key the form has no field for at the first field', () => {
		expect(refusalView(new RefusalError('No.', { colour: 'Unknown' }, 400), fieldIds).errors).toEqual([
			{ message: 'Unknown', targetId: 'who' }
		]);
	});

	it('says the connection is the problem for a request that never arrived', () => {
		expect(refusalView(new TypeError('Failed to fetch'), fieldIds).errors).toEqual([
			{ message: CONNECTION_PROBLEM, targetId: 'who' }
		]);
	});
});

describe('refusingFetcher', () => {
	it('hands a good response through', async () => {
		const response = new Response('{}', { status: 200 });
		const fetcher = refusingFetcher(vi.fn(() => Promise.resolve(response)));

		expect(await fetcher('/x')).toBe(response);
	});

	it('throws the refusal with its status and the fields it named', async () => {
		const body = JSON.stringify({ code: 'INVALID_ARGUMENT', message: 'No.', details: { notes: 'Too long' } });
		const fetcher = refusingFetcher(vi.fn(() => Promise.resolve(new Response(body, { status: 400 }))));

		let refusal: unknown;
		try {
			await fetcher('/x');
		} catch (error) {
			refusal = error;
		}

		expect(refusal).toBeInstanceOf(RefusalError);
		expect(refusal).toMatchObject({ status: 400, message: 'No.', details: { notes: 'Too long' } });
	});
});
