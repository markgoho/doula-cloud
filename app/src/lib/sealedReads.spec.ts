import { describe, expect, it, vi } from 'vitest';
import { FIELD_CHOICES, loadSealedReads, readWords, sourceIcon, type SealedRead } from './sealedReads.js';
import { jsonResponse } from './testResponse.js';

const read: SealedRead = { id: 'read-1', at: '2026-12-02T15:00:00Z', readerName: 'Renata Alvarez', source: 'payer', fields: ['sex', 'member_id'] };

describe('readWords', () => {
	it('names where the details were read, then which ones, the member ID first', () => {
		expect(readWords(read)).toBe('Payer: member ID, sex');
	});

	it('keeps the capital of a Claim', () => {
		expect(readWords({ ...read, source: 'activity', fields: ['paper_claim'] })).toBe('Activity, first time that day: paper Claim');
	});

	it('says a place that is its own detail once', () => {
		expect(readWords({ ...read, source: 'notes', fields: ['note'] })).toBe('Notes');
	});

	it('gives each place an icon', () => {
		expect(sourceIcon(read)).toBe('identification-card');
	});

	it('offers every detail, all of them first', () => {
		expect(FIELD_CHOICES.slice(0, 2)).toEqual([
			{ value: '', label: 'All details' },
			{ value: 'member_id', label: 'Member ID' }
		]);
		expect(FIELD_CHOICES).toHaveLength(13);
	});
});

describe('loadSealedReads', () => {
	const target = { practiceId: 'practice-1', clientId: 'client-1' };

	it('asks for one detail and the next page', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [read], hasMore: false }));

		await expect(loadSealedReads(fetcher, { ...target, field: 'member_id', cursor: 'abc' })).resolves.toEqual({ items: [read], hasMore: false });
		expect(fetcher.mock.calls[0]?.[0]).toContain('/clients/client-1/sealed-reads?field=member_id&cursor=abc');
	});

	it('throws the words of a refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(new Response('Only an Owner can do this', { status: 403 }));

		await expect(loadSealedReads(fetcher, { ...target, field: '', cursor: '' })).rejects.toThrow('Only an Owner can do this');
	});
});
