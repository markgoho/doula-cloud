import { SERVICE_PROBLEM } from './formErrors.js';
import { describe, expect, it, vi } from 'vitest';
import {
	loadWebsite,
	saveWebsite,
	WebsiteValidationError,
	MAX_FACT_LENGTH
} from './website.js';
import type { Fetcher } from './fetcher.js';
import { jsonResponse as response } from './testResponse.js';

const undeclared = {
	mode: 'undeclared',
	ownUrl: '',
	serviceDescription: '',
	cancellationPolicy: '',
	updatedBy: '',
	updatedAt: ''
};

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
	try {
		await promise;
	} catch (error) {
		return error;
	}
	throw new Error('expected the promise to reject');
}

describe('loadWebsite', () => {
	it('reads a Practice that has not answered as undeclared rather than an error', async () => {
		const fetcher: Fetcher = vi.fn(() => Promise.resolve(response(undeclared)));

		await expect(loadWebsite(fetcher, 'practice-1')).resolves.toEqual(undeclared);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/website');
	});

	it('throws with the server sentence on a failure', async () => {
		const fetcher: Fetcher = vi.fn(() =>
			Promise.resolve(
				response({ code: 'INTERNAL_ERROR', message: 'internal error' }, 500)
			)
		);

		await expect(loadWebsite(fetcher, 'practice-1')).rejects.toThrow(SERVICE_PROBLEM);
	});
});

describe('saveWebsite', () => {
	it('sends the declaration as a full replacement', async () => {
		const fetcher: Fetcher = vi.fn(() =>
			Promise.resolve(response({ ...undeclared, mode: 'own', ownUrl: 'https://example.com' }))
		);

		const saved = await saveWebsite(fetcher, 'practice-1', {
			mode: 'own',
			ownUrl: 'example.com'
		});

		expect(saved.mode).toBe('own');
		expect(fetcher).toHaveBeenCalledWith(
			'/api/practices/practice-1/website',
			expect.objectContaining({ method: 'PUT' })
		);
	});

	it('turns a 400 into a WebsiteValidationError carrying the field details', async () => {
		const fetcher: Fetcher = vi.fn(() =>
			Promise.resolve(
				response(
					{
						code: 'INVALID_ARGUMENT',
						message: "We couldn't read this request",
						details: { ownUrl: 'Enter a web address in the correct format' }
					},
					400
				)
			)
		);

		await expect(
			saveWebsite(fetcher, 'practice-1', { mode: 'own', ownUrl: 'coming soon' })
		).rejects.toBeInstanceOf(WebsiteValidationError);

		const error = await rejectionOf(saveWebsite(fetcher, 'practice-1', { mode: 'own', ownUrl: 'coming soon' }));

		expect(error).toBeInstanceOf(WebsiteValidationError);
		expect((error as WebsiteValidationError).fieldErrors.ownUrl).toBe(
			'Enter a web address in the correct format'
		);
	});

	it.each(['only a Practice Owner can do that', 'null', '42', '"text"'])('reports a 400 whose body %s is not a JSON object as its own text, with no field details', async (body) => {
		const fetcher: Fetcher = vi.fn(() => Promise.resolve(response(body, 400)));

		const error = await rejectionOf(saveWebsite(fetcher, 'practice-1', { mode: 'own', ownUrl: 'example.com' }));

		expect(error).toBeInstanceOf(WebsiteValidationError);
		expect((error as WebsiteValidationError).message).toBe(body);
		expect((error as WebsiteValidationError).fieldErrors).toEqual({});
	});

	it('reads a 400 whose body names no details and no message', async () => {
		const fetcher: Fetcher = vi.fn(() => Promise.resolve(response({}, 400)));

		const error = await rejectionOf(saveWebsite(fetcher, 'practice-1', { mode: 'own', ownUrl: 'example.com' }));

		expect((error as WebsiteValidationError).fieldErrors).toEqual({});
	});

	it('throws a plain Error for a refusal that is not a validation failure', async () => {
		const fetcher: Fetcher = vi.fn(() =>
			Promise.resolve(response('only a Practice Owner can do that', 403))
		);

		await expect(
			saveWebsite(fetcher, 'practice-1', { mode: 'own', ownUrl: 'example.com' })
		).rejects.toThrow('only a Practice Owner can do that');
	});
});

describe('MAX_FACT_LENGTH', () => {
	it('is the same budget the server enforces', () => {
		expect(MAX_FACT_LENGTH).toBe(500);
	});
});
