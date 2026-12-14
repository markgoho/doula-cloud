// jscpd:ignore-start -- the load-and-save fetcher cases every settings module spec repeats over its own path and body
import { describe, expect, it, vi } from 'vitest';
import { loadPracticeBilling, savePracticeBilling, type PracticeBilling } from './practiceBilling.js';
import { jsonResponse } from './testResponse.js';

const billing: PracticeBilling = {
	billingName: 'Riverside Doulas LLC',
	addressLine1: '12 Main St',
	addressLine2: '',
	addressLocality: 'Rochester',
	addressRegion: 'NY',
	addressPostalCode: '14604',
	phone: '585-555-0100',
	ein: '123456789',
	npi: '1234567893'
};

describe('loadPracticeBilling', () => {
	it('reads the details from the Practice path', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(billing));

		const result = await loadPracticeBilling(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/billing-details');
		expect(result).toEqual(billing);
	});

	it('throws the refusal on a non-2xx answer', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ message: 'internal error' }, 500));

		await expect(loadPracticeBilling(fetcher, 'practice-1')).rejects.toThrow('internal error');
	});
});

describe('savePracticeBilling', () => {
	it('puts every field as JSON', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(billing));

		const result = await savePracticeBilling(fetcher, 'practice-1', billing);

		const [path, init] = fetcher.mock.calls[0];
		expect(path).toBe('/api/practices/practice-1/billing-details');
		expect(init.method).toBe('PUT');
		expect(JSON.parse(init.body)).toEqual(billing);
		expect(result).toEqual(billing);
	});

	it('throws the refusal on a non-2xx answer', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ message: 'internal error' }, 500));

		await expect(savePracticeBilling(fetcher, 'practice-1', billing)).rejects.toThrow('internal error');
	});
});
// jscpd:ignore-end
