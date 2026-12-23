import { describe, expect, it, vi } from 'vitest';
import { eraseClient, finishErasure, loadEraseEligibility, loadErasureHold, recordClientTold } from './clientErasure.js';
import { jsonResponse as response } from './testResponse.js';

describe('loadEraseEligibility', () => {
	it('reads the erasure precheck for a Client with nothing blocking her', async () => {
		const body = { unsettledInvoices: [] };
		const fetcher = vi.fn().mockResolvedValue(response(body));

		const result = await loadEraseEligibility(fetcher, 'practice-1', 'client-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/client-1/erasure');
		expect(result).toEqual(body);
	});

	it('names the invoices standing in the way', async () => {
		const body = {
			unsettledInvoices: [
				{ invoiceId: 'invoice-1', status: 'open', amountCents: 150_000, currency: 'usd', createdAt: '2027-01-05T00:00:00Z' }
			]
		};
		const fetcher = vi.fn().mockResolvedValue(response(body));

		const result = await loadEraseEligibility(fetcher, 'practice-1', 'client-1');

		expect(result).toEqual(body);
	});

	it('reports a Client already erased', async () => {
		const body = { erasedAt: '2027-02-01T00:00:00Z', unsettledInvoices: [] };
		const fetcher = vi.fn().mockResolvedValue(response(body));

		const result = await loadEraseEligibility(fetcher, 'practice-1', 'client-1');

		expect(result).toEqual(body);
	});

	it('throws with the response body text on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('only a Practice Owner can do that', 403));

		await expect(loadEraseEligibility(fetcher, 'practice-1', 'client-1')).rejects.toThrow(
			'only a Practice Owner can do that'
		);
	});
});

describe('eraseClient', () => {
	it('posts to the erasure path and returns the outcome', async () => {
		const outcome = {
			erasedAt: '2027-02-01T00:00:00Z',
			portalAccountQueued: false
		};
		const fetcher = vi.fn().mockResolvedValue(response(outcome));

		const result = await eraseClient(fetcher, 'practice-1', 'client-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/client-1/erasure', {
			method: 'POST'
		});
		expect(result).toEqual(outcome);
	});

	it('throws with the response body text on a 409 -- already erased, or a race on an unsettled invoice', async () => {
		const fetcher = vi
			.fn()
			.mockResolvedValue(response("this client's data has already been erased", 409));

		await expect(eraseClient(fetcher, 'practice-1', 'client-1')).rejects.toThrow(
			"this client's data has already been erased"
		);
	});
});

describe('loadErasureHold', () => {
	it('reads what the Erasure held', async () => {
		const body = { held: true, until: '2032-12-10', fields: { familyName: 'Lovelace' }, memberIds: ['AB12345C'] };
		const fetcher = vi.fn().mockResolvedValue(response(body));

		expect(await loadErasureHold(fetcher, 'practice-1', 'client-1')).toEqual(body);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/client-1/erasure-hold');
	});

	it('throws with the response body text on a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('only a Practice Owner can do that', 403));

		await expect(loadErasureHold(fetcher, 'practice-1', 'client-1')).rejects.toThrow('only a Practice Owner can do that');
	});
});

describe('recordClientTold', () => {
	it('posts to the told path and returns the hold', async () => {
		const body = { held: true, toldAt: '2026-12-23T12:00:00Z', toldBy: 'Renata Alvarez' };
		const fetcher = vi.fn().mockResolvedValue(response(body));

		expect(await recordClientTold(fetcher, 'practice-1', 'client-1')).toEqual(body);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/client-1/erasure-hold/told', { method: 'POST' });
	});

	it('throws with the refusal when it was already recorded', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('Someone already recorded that this Client was told', 409));

		await expect(recordClientTold(fetcher, 'practice-1', 'client-1')).rejects.toThrow('already recorded');
	});
});

describe('finishErasure', () => {
	it('posts to the finish path and returns the hold', async () => {
		const body = { held: false, finishedAt: '2032-12-10T12:00:00Z' };
		const fetcher = vi.fn().mockResolvedValue(response(body));

		expect(await finishErasure(fetcher, 'practice-1', 'client-1')).toEqual(body);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/client-1/erasure-hold/finish', { method: 'POST' });
	});

	it('throws with the refusal when the period has not ended', async () => {
		const fetcher = vi.fn().mockResolvedValue(response('These records must be kept until December 10, 2032', 409));

		await expect(finishErasure(fetcher, 'practice-1', 'client-1')).rejects.toThrow('December 10, 2032');
	});
});
