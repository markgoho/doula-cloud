import { describe, expect, it, vi } from 'vitest';
import { noticeCount, noticeEmail, readNotices, recordNoticeSent, type ClearinghouseNotice } from './clearinghouseNotices.ts';

const notice: ClearinghouseNotice = {
	id: 'n-1',
	practiceName: 'Rooted',
	forTesting: false,
	change: 'withdrawn',
	changedAt: '2026-12-20T15:00:00Z',
	to: 'to@example.com',
	copyTo: 'copy@example.com',
	subject: 'Rooted & Co',
	body: 'Hello,\nNPI: 1'
};

function answering(status: number, body: unknown) {
	return vi.fn<typeof fetch>(async () => Response.json(body, { status }));
}

describe('noticeCount', () => {
	it('counts one and many', () => {
		expect(noticeCount(1)).toBe('1 notice to send to Stedi');
		expect(noticeCount(2)).toBe('2 notices to send to Stedi');
	});
});

describe('noticeEmail', () => {
	it('fills in the email the notice is', () => {
		expect(noticeEmail(notice)).toBe(
			'mailto:to@example.com?cc=copy%40example.com&subject=Rooted%20%26%20Co&body=Hello%2C%0D%0ANPI%3A%201'
		);
	});
});

describe('readNotices', () => {
	it('reads what is owed', async () => {
		const owed = { total: 1, items: [notice] };
		const fetcher = answering(200, owed);

		expect(await readNotices(fetcher)).toEqual({ kind: 'ok', value: owed });
		expect(fetcher).toHaveBeenCalledWith('/api/clearinghouse-notices', { credentials: 'include' });
	});
});

describe('recordNoticeSent', () => {
	it('sends the change the operator read, under its key', async () => {
		const sent = { change: 'withdrawn', sentAt: '2026-12-22T15:00:00Z' };
		const fetcher = answering(200, sent);

		expect(await recordNoticeSent(notice, 'key-1', fetcher)).toEqual({ kind: 'ok', value: sent });
		expect(fetcher).toHaveBeenCalledWith('/api/clearinghouse-notices/n-1/sent', {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-1' },
			body: '{"change":"withdrawn"}'
		});
	});
});
