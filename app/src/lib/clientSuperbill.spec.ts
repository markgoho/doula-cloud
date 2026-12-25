import { SERVICE_PROBLEM } from './formErrors.js';
import { describe, expect, it, vi } from 'vitest';
import {
	clientSuperbillFilename,
	downloadClientSuperbillPdf,
	loadClientSuperbills,
	type ClientSuperbill
} from './clientSuperbill.js';

const superbill: ClientSuperbill = {
	superbillId: 's1',
	reference: 'SB-0001',
	issuedAt: '2027-03-20T16:00:00Z',
	totalCents: 5000,
	lineCount: 1
};

describe('the Client portal Receipts for insurance', () => {
	it('reads the issued Superbills of one Engagement', async () => {
		const fetcher = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ items: [superbill], outOfDate: true }) });

		expect(await loadClientSuperbills(fetcher, 'e1')).toEqual({ items: [superbill], outOfDate: true });
		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/e1/superbills');
	});

	it('throws the server words when the read fails', async () => {
		const fetcher = vi.fn().mockResolvedValue(new Response('nope', { status: 500 }));

		await expect(loadClientSuperbills(fetcher, 'e1')).rejects.toThrow(SERVICE_PROBLEM);
	});

	it('fetches one PDF and names the file for its reference', async () => {
		const fetcher = vi.fn().mockResolvedValue(new Response('pdf', { status: 200 }));

		await downloadClientSuperbillPdf(fetcher, 'e1', 's1');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/e1/superbills/s1/pdf');
		expect(clientSuperbillFilename(superbill)).toBe('receipt-SB-0001.pdf');
	});
});
