import { describe, expect, it, vi } from 'vitest';
import { RefusalError } from './formErrors.js';
import { bodyText } from './testResponse.js';
import {
	RequestMovedOn,
	askForVisit,
	askedWhen,
	cancelVisitRequest,
	changeVisitRequest,
	dayLabel,
	dayOption,
	daysSaid,
	loadVisitRequest,
	orList,
	stillAskable
} from './visitRequest.js';

// jscpd:ignore-start -- a Response stand-in, as the hub spec has
function reply(status: number, body: unknown = {}): Response {
	return {
		ok: status < 400,
		status,
		headers: new Headers(),
		json: () => Promise.resolve(body),
		text: () => Promise.resolve(JSON.stringify(body))
	} as Response;
}

// jscpd:ignore-end

const input = { days: ['2026-12-22'], timesOfDay: ['morning' as const], note: '' };

const run = (from: string, count: number) =>
	Array.from({ length: count }, (_, index) => new Date(Date.parse(`${from}T00:00:00Z`) + index * 86_400_000).toISOString().slice(0, 10));

describe('how a day is said', () => {
	it('keeps a calendar day on its own day whatever zone the reader is in', () => {
		expect(dayLabel('2026-12-18')).toBe('Fri Dec 18');
		expect(dayLabel('2027-01-01')).toBe('Fri Jan 1');
	});

	it('draws a box as the whole day, so no box has a second line', () => {
		expect(dayOption('2026-12-30')).toEqual({ value: '2026-12-30', label: 'Wed Dec 30' });
		expect(dayOption('2027-01-01')).toEqual({ value: '2027-01-01', label: 'Fri Jan 1' });
	});

	it('lists the way a person says it', () => {
		expect(orList([])).toBe('');
		expect(orList(['a'])).toBe('a');
		expect(orList(['a', 'b'])).toBe('a or b');
		expect(orList(['a', 'b', 'c'])).toBe('a, b or c');
	});

	it('says what she asked for, with or without a time of day', () => {
		expect(askedWhen({ days: ['2026-12-18', '2026-12-21', '2026-12-22'], timesOfDay: ['morning'] })).toBe(
			'Fri Dec 18, Mon Dec 21 or Tue Dec 22, morning'
		);
		expect(askedWhen({ days: ['2026-12-18'], timesOfDay: [] })).toBe('Fri Dec 18');
	});

	it('says days that run together as a range', () => {
		expect(daysSaid(['2026-12-17'])).toBe('Thu Dec 17');
		expect(daysSaid(['2026-12-17', '2026-12-18'])).toBe('Thu Dec 17 or Fri Dec 18');
		expect(daysSaid(run('2026-12-17', 3))).toBe('Thu Dec 17 to Sat Dec 19');
		expect(daysSaid(run('2026-12-17', 14))).toBe('Thu Dec 17 to Wed Dec 30');
		expect(daysSaid(['2026-12-19', '2026-12-20', '2026-12-22'])).toBe('Sat Dec 19, Sun Dec 20 or Tue Dec 22');
		expect(daysSaid(['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-21', '2026-12-23'])).toBe('Thu Dec 17 to Sat Dec 19, Mon Dec 21 or Wed Dec 23');
		expect(daysSaid(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])).toBe('Wed Dec 30 to Sat Jan 2');
		expect(daysSaid([])).toBe('');
		expect(askedWhen({ days: run('2026-12-17', 14), timesOfDay: ['morning', 'evening'] })).toBe('Thu Dec 17 to Wed Dec 30, morning or evening');
	});

	it('drops a day that is no longer among the 14', () => {
		expect(stillAskable(['2026-12-01', '2026-12-18'], ['2026-12-17', '2026-12-18'])).toEqual(['2026-12-18']);
	});
});

describe('the requests it sends', () => {
	it('reads her state', async () => {
		const fetcher = vi.fn().mockResolvedValue(reply(200, { canAsk: true, askableDays: ['2026-12-17'] }));
		await expect(loadVisitRequest(fetcher, 'e1')).resolves.toEqual({ canAsk: true, askableDays: ['2026-12-17'], request: undefined });
		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/e1/visit-request');
	});

	it('refuses a read that lists no day to ask for', async () => {
		const fetcher = vi.fn().mockResolvedValue(reply(200, { canAsk: true, askableDays: [] }));
		await expect(loadVisitRequest(fetcher, 'e1')).rejects.toThrow('no day to ask for');
	});

	it('refuses a read that is refused', async () => {
		const fetcher = vi.fn().mockResolvedValue(reply(403, { message: 'No' }));
		await expect(loadVisitRequest(fetcher, 'e1')).rejects.toThrow('No');
	});

	it('asks with a POST and no key of its own', async () => {
		const fetcher = vi.fn().mockResolvedValue(reply(201, { id: 'r1' }));
		await expect(askForVisit(fetcher, 'e1', input)).resolves.toEqual({ id: 'r1' });
		const init = fetcher.mock.calls[0]?.[1] as RequestInit;
		expect(init.method).toBe('POST');
		expect(init.headers).not.toHaveProperty('Idempotency-Key');
		expect(JSON.parse(bodyText(init))).toEqual(input);
	});

	it('keys a change, and sends the same key again until the first try settles', async () => {
		const fetcher = vi
			.fn()
			.mockRejectedValueOnce(new TypeError('offline'))
			.mockResolvedValueOnce(reply(200, { id: 'r1' }))
			.mockResolvedValueOnce(reply(200, { id: 'r1' }));
		await expect(changeVisitRequest(fetcher, 'e1', input)).rejects.toThrow("We couldn't reach the service. Check your connection and try again.");
		await changeVisitRequest(fetcher, 'e1', input);
		await changeVisitRequest(fetcher, 'e1', input);
		const keys = fetcher.mock.calls.map((call) => (call[1] as { headers: Record<string, string> }).headers['Idempotency-Key']);
		expect(keys[0]).toBe(keys[1]);
		expect(keys[2]).not.toBe(keys[1]);
	});

	it('cancels with a DELETE and keeps the key through a server error', async () => {
		const fetcher = vi.fn().mockResolvedValueOnce(reply(503, { message: 'Down' })).mockResolvedValueOnce(reply(204));
		await expect(cancelVisitRequest(fetcher, 'e1')).rejects.toThrow('Down');
		await cancelVisitRequest(fetcher, 'e1');
		const [first, second] = fetcher.mock.calls.map((call) => call[1] as { method: string; headers: Record<string, string> });
		expect(first?.method).toBe('DELETE');
		expect(first?.headers['Idempotency-Key']).toBe(second?.headers['Idempotency-Key']);
	});

	it('tells a request already answered from any other refusal', async () => {
		const moved = vi.fn().mockResolvedValue(reply(409, { code: 'VISIT_REQUEST_NOT_WAITING', message: 'That request was already answered' }));
		await expect(cancelVisitRequest(moved, 'e1')).rejects.toBeInstanceOf(RequestMovedOn);
		await expect(cancelVisitRequest(moved, 'e1')).rejects.toThrow('That request was already answered');
	});

	it.each(['CONFLICT', 'FAILED_PRECONDITION'])('reads a 409 %s on an ask as the request having moved on', async (code) => {
		const fetcher = () => Promise.resolve(Response.json({ code, message: 'You already asked for a visit' }, { status: 409 }));
		await expect(askForVisit(fetcher, 'e1', input)).rejects.toThrow(new RequestMovedOn('You already asked for a visit'));
	});

	it.each(['SOMETHING_ELSE', 'IDEMPOTENCY_KEY_REUSED', 'IDEMPOTENCY_KEY_IN_FLIGHT'])('does not read a 409 %s as the request having moved on', async (code) => {
		const fetcher = () => Promise.resolve(Response.json({ code, message: 'That did not go through' }, { status: 409 }));
		const refused = askForVisit(fetcher, 'e1', input);
		await expect(refused).rejects.toBeInstanceOf(RefusalError);
		await expect(refused).rejects.toThrow('That did not go through');
	});
});
