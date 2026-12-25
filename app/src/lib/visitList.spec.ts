import { describe, expect, it, vi } from 'vitest';
import { SERVICE_PROBLEM, RefusalError } from './formErrors.js';
import { jsonResponse } from './testResponse.js';
import {
	ListMovedOn,
	addPortalItem,
	addStaffItem,
	changePortalItem,
	changeStaffItem,
	loadVisitList,
	markItemDone,
	portalItems,
	removePortalItem,
	removeStaffItem,
	staffItems
} from './visitList.js';

const reference = { practiceId: 'p1', engagementId: 'e1' };
const list = '/api/portal/engagements/e1/visit-list';

const busy = () => Promise.resolve(jsonResponse({ code: 'X', message: 'The service is busy' }, 500));

describe('the acts', () => {
	it('sends each to its own route, and keys the ones apiFetch does not', async () => {
		const fetcher = vi.fn((_path: string, _init?: RequestInit) => Promise.resolve(jsonResponse({ itemId: 'i1' })));

		await addPortalItem(fetcher, 'e1', 'Night feeds');
		await changePortalItem(fetcher, 'e1', 'i1', { text: 'Naps', was: 'Night feeds' });
		await removePortalItem(fetcher, 'e1', 'i1');
		await addStaffItem(fetcher, reference, 'Car seat');
		await changeStaffItem(fetcher, reference, 'i1', { text: 'Stroller', was: 'Car seat' });
		await removeStaffItem(fetcher, reference, 'i1');
		await markItemDone(fetcher, reference, 'i1');

		expect(fetcher.mock.calls.map(([path, init]) => [init?.method, path, init?.body])).toEqual([
			['POST', list, '{"text":"Night feeds"}'],
			['PUT', `${list}/i1`, '{"text":"Naps","was":"Night feeds"}'],
			['DELETE', `${list}/i1`, undefined],
			['POST', '/api/practices/p1/engagements/e1/visit-list', '{"text":"Car seat"}'],
			['PUT', '/api/practices/p1/engagements/e1/visit-list/i1', '{"text":"Stroller","was":"Car seat"}'],
			['DELETE', '/api/practices/p1/engagements/e1/visit-list/i1', undefined],
			['PUT', '/api/practices/p1/engagements/e1/visit-list/i1/done', undefined]
		]);
		expect(new Headers(fetcher.mock.calls[1]?.[1]?.headers).get('Idempotency-Key')).toBeTruthy();
	});

	it.each([
		[404, 'NOT_FOUND'],
		[409, 'CONFLICT'],
		[409, 'FAILED_PRECONDITION']
	])('says the list moved on for a %i %s', async (status, code) => {
		const fetcher = () => Promise.resolve(Response.json({ code, message: 'That item was already removed' }, { status }));
		await expect(removePortalItem(fetcher, 'e1', 'i1')).rejects.toThrow(new ListMovedOn('That item was already removed'));
	});

	it.each([
		[404, 'SOMETHING_ELSE'],
		[409, 'SOMETHING_ELSE'],
		[409, 'IDEMPOTENCY_KEY_REUSED'],
		[409, 'IDEMPOTENCY_KEY_IN_FLIGHT']
	])('does not say the list moved on for a %i %s', async (status, code) => {
		const fetcher = () => Promise.resolve(Response.json({ code, message: 'That did not go through' }, { status }));
		const refused = removePortalItem(fetcher, 'e1', 'i1');
		await expect(refused).rejects.toBeInstanceOf(RefusalError);
		await expect(refused).rejects.toThrow('That did not go through');
	});

	it('throws any other refusal, and a refused read, as they are', async () => {
		await expect(addPortalItem(busy, 'e1', 'x')).rejects.not.toBeInstanceOf(ListMovedOn);
		await expect(loadVisitList(busy, 'e1')).rejects.toThrow(SERVICE_PROBLEM);
	});
});

describe('the items as drawn', () => {
	it('lets a Client change only an open item of their own', () => {
		const items = [
			{ itemId: '1', text: 'a', isYours: true, isDone: false },
			{ itemId: '2', text: 'b', isYours: true, isDone: true },
			{ itemId: '3', text: 'c', isYours: false, addedBy: 'Priya Raman', isDone: false }
		];
		const drawn = portalItems({ items, canAdd: true, hasEnded: false });
		expect(drawn.map(({ facts, canChange }) => [facts, canChange])).toEqual([
			[['Added by you'], true],
			[['Added by you'], false],
			[['Added by Priya Raman'], false]
		]);
	});

	it('tells Staff who added and who finished each, and when', () => {
		const open = { itemId: '1', text: 'a', addedBy: 'Jordan Client', addedAt: '2020-12-18T03:00:00Z' };
		const drawn = staffItems([open, { ...open, doneBy: 'Priya Raman', doneAt: '2020-12-19T15:00:00Z' }], 'America/New_York', 's1');
		expect(drawn.map(({ facts, canMarkDone }) => [facts, canMarkDone])).toEqual([
			[['Added by Jordan Client, Dec 17, 2020'], true],
			[['Added by Jordan Client, Dec 17, 2020', 'Marked done by Priya Raman, Dec 19, 2020'], false]
		]);
	});

	it('lets a Staff member change only an open item of their own', () => {
		const open = { itemId: '1', text: 'a', addedBy: 'Priya Raman', addedByStaffId: 's1', addedAt: '2020-12-18T03:00:00Z' };
		const drawn = staffItems(
			[
				open,
				{ ...open, doneBy: 'Priya Raman', doneAt: '2020-12-19T15:00:00Z' },
				{ ...open, addedByStaffId: 's2' },
				{ ...open, addedBy: 'Jordan Client', addedByStaffId: undefined }
			],
			'America/New_York',
			's1'
		);
		expect(drawn.map(({ canChange }) => canChange)).toEqual([true, false, false, false]);
	});
});
