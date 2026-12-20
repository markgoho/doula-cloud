import { describe, expect, it, vi } from 'vitest';
import { jsonResponse } from './testResponse.js';
import { sentRequests } from '#testing/sentRequests.js';
import {
	DISMISSAL_REASONS,
	countWaitingConsultationRequests,
	dismissConsultationRequest,
	dismissalReasonLabel,
	linkConsultationRequest,
	replyToConsultationRequest,
	undoConsultationRequestReply,
	loadConsultationRequest,
	loadConsultationRequests
} from './consultationRequest.js';

const base = '/api/practices/practice-1/consultation-requests';

function refusal(status: number) {
	return vi.fn().mockResolvedValue(Response.json({ error: { message: 'Nope' } }, { status }));
}

describe('reading Consultation Requests', () => {
	it('reads the first page, and a later one by cursor', async () => {
		const fetcher = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse({ items: [], hasMore: false })));

		await loadConsultationRequests(fetcher, 'practice-1');
		await loadConsultationRequests(fetcher, 'practice-1', 'a b');

		expect(sentRequests(fetcher).map(([path]) => path)).toEqual([base, `${base}?cursor=a%20b`]);
	});

	it('reads one request by its id', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ requestId: 'r1', state: 'waiting' }));

		expect(await loadConsultationRequest(fetcher, 'practice-1', 'r1')).toMatchObject({ requestId: 'r1' });
		expect(fetcher).toHaveBeenCalledWith(`${base}/r1`);
	});

	it('throws the refusal rather than returning it', async () => {
		await expect(loadConsultationRequests(refusal(403), 'practice-1')).rejects.toThrow('Nope');
		await expect(loadConsultationRequest(refusal(404), 'practice-1', 'r1')).rejects.toThrow('Nope');
	});

	it('asks for the unreplied requests only when told to', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadConsultationRequests(fetcher, 'practice-1', '', true);
		await loadConsultationRequests(fetcher, 'practice-1', 'next', true);

		expect(fetcher).toHaveBeenNthCalledWith(1, `${base}?unreplied=true`);
		expect(fetcher).toHaveBeenNthCalledWith(2, `${base}?cursor=next&unreplied=true`);
	});

	it('counts the waiting page, and says when more lie past it', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [{}, {}], hasMore: true }));

		expect(await countWaitingConsultationRequests(fetcher, 'practice-1')).toEqual({ count: 2, hasMore: true });
	});
});

describe('acting on a Consultation Request', () => {
	it('dismisses with a reason', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await dismissConsultationRequest(fetcher, 'practice-1', 'r1', 'duplicate');

		expect(fetcher).toHaveBeenCalledWith(
			`${base}/r1/dismiss`,
			expect.objectContaining({ method: 'POST', body: JSON.stringify({ reason: 'duplicate' }) })
		);
	});

	it('links to a Client on file', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await linkConsultationRequest(fetcher, 'practice-1', 'r1', 'c1');

		expect(fetcher).toHaveBeenCalledWith(
			`${base}/r1/link`,
			expect.objectContaining({ body: JSON.stringify({ clientId: 'c1' }) })
		);
	});

	it('records a reply, and takes it back', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({}));

		await replyToConsultationRequest(fetcher, 'practice-1', 'r1');
		await undoConsultationRequestReply(fetcher, 'practice-1', 'r1');

		expect(fetcher).toHaveBeenCalledWith(`${base}/r1/reply`, expect.objectContaining({ method: 'POST' }));
		expect(fetcher).toHaveBeenCalledWith(`${base}/r1/unreply`, expect.objectContaining({ method: 'POST' }));
		await expect(replyToConsultationRequest(refusal(409), 'practice-1', 'r1')).rejects.toThrow('Nope');
	});

	it('throws a refusal', async () => {
		await expect(dismissConsultationRequest(refusal(409), 'practice-1', 'r1', 'duplicate')).rejects.toThrow('Nope');
	});
});

describe('the dismissal reasons', () => {
	it('has words for every reason', () => {
		for (const { value, label } of DISMISSAL_REASONS) expect(dismissalReasonLabel(value)).toBe(label);
		expect(DISMISSAL_REASONS).toHaveLength(5);
	});
});
