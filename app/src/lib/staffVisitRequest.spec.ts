import { describe, expect, it, vi } from 'vitest';
import { RefusalError } from './formErrors.js';
import { doulaNames, isAlreadyAnswered, loadVisitRequests, visitRequestsPath, type StaffVisitRequest } from './staffVisitRequest.js';

// jscpd:ignore-start -- a Response stand-in, as the Client side's spec has
function reply(status: number, body: unknown = {}): Response {
	return {
		ok: status < 400,
		status,
		json: () => Promise.resolve(body),
		text: () => Promise.resolve(JSON.stringify(body))
	} as Response;
}
// jscpd:ignore-end

describe('the path of the waiting requests', () => {
	it('is the Practice alone, or narrowed to a Client or a Doula', () => {
		expect(visitRequestsPath('p1')).toBe('/api/practices/p1/visit-requests');
		expect(visitRequestsPath('p1', { clientId: 'c1', staffId: 's1' })).toBe('/api/practices/p1/visit-requests?clientId=c1&staffId=s1');
		expect(visitRequestsPath('p1', { staffId: undefined })).toBe('/api/practices/p1/visit-requests');
	});
});

describe('reading the waiting requests', () => {
	it('returns the items', async () => {
		const fetcher = vi.fn().mockResolvedValue(reply(200, { items: [{ id: 'r1' }] }));

		expect(await loadVisitRequests(fetcher, 'p1', { clientId: 'c1' })).toEqual([{ id: 'r1' }]);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/p1/visit-requests?clientId=c1');
	});

	it('reads a body with no items as none', async () => {
		const fetcher = vi.fn().mockResolvedValue(reply(200, {}));

		expect(await loadVisitRequests(fetcher, 'p1')).toEqual([]);
	});

	it('throws the refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(reply(500, { message: 'No.' }));

		await expect(loadVisitRequests(fetcher, 'p1')).rejects.toBeInstanceOf(RefusalError);
	});
});

describe('someone answered first', () => {
	it('is the refusal with its own code, and nothing else', () => {
		const answered = new RefusalError('Someone already answered that request', undefined, 409, 'VISIT_REQUEST_NOT_WAITING');
		const other = new RefusalError('Conflict', undefined, 409, 'SOMETHING_ELSE');

		expect(isAlreadyAnswered(answered)).toBe(true);
		expect(isAlreadyAnswered(other)).toBe(false);
		expect(isAlreadyAnswered(new Error('nope'))).toBe(false);
	});
});

describe('the Doulas on a request', () => {
	it('are their names in a line', () => {
		const request = { doulas: [{ staffId: 'a', name: 'Priya Raman' }, { staffId: 'b', name: 'Lena Vasquez' }] } as StaffVisitRequest;

		expect(doulaNames(request)).toBe('Priya Raman, Lena Vasquez');
	});
});
