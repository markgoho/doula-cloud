import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClientListItem } from '#lib/client.js';
import type { Fetcher } from '#lib/fetcher.js';
import { forgetSignal, noteNoSignal } from '#lib/signalState.svelte.js';
import { jsonResponse } from '#lib/testResponse.js';
import { sentJson } from '#testing/sentRequests.js';
import { findClients, partAsked } from './findClient.js';

function client(overrides: Partial<ClientListItem>): ClientListItem {
	return { clientId: 'c1', name: 'Millie Boyd', email: '', hasWork: false, standing: 'live', emailSuppressed: false, careGroup: 'dueLater', ...overrides };
}

const millie = client({ openEngagements: [{ engagementId: 'e1', engagementStatus: 'active', kind: 'postpartum' }] });
const mills = client({ clientId: 'c2', name: 'Rosa Millay', careGroup: 'past' });
const newcomer = client({ clientId: 'c3', name: 'Milly Okafor', careGroup: 'notYet' });

/**
Answers each name with the Clients it is given, and the bare list with `held`.
*/
function answering(byName: Record<string, ClientListItem[]>, { hasMore = false, held }: { hasMore?: boolean; held?: ClientListItem[] } = {}) {
	return vi.fn<Fetcher>((_path, init) => {
		if (init?.body === undefined) return Promise.resolve(jsonResponse({ items: held, hasMore: false }));
		if (held) {
			noteNoSignal();
			return Promise.reject(new TypeError('no signal'));
		}
		return Promise.resolve(jsonResponse({ items: byName[(sentJson(init) as { name: string }).name] ?? [], hasMore }));
	});
}

const find = (fetcher: Fetcher, words: string) => findClients(fetcher, 'p1', words, 'America/New_York');

afterEach(() => {
	forgetSignal();
});

describe('partAsked', () => {
	it.each([
		['millie visits', { name: 'millie', parts: ['Visits'] }],
		['Millie Boyd care plan', { name: 'Millie Boyd', parts: ['Care Plan'] }],
		['millie inv', { name: 'millie', parts: ['Invoices'] }],
		['millie birth', { name: 'millie', parts: ['Birth Plan'] }]
	])('reads %s', (words, asked) => {
		expect(partAsked(words)).toEqual(asked);
	});

	it.each(['millie', 'visits', 'millie b', 'millie boyd'])('finds no part in %s', (words) => {
		expect(partAsked(words)).toBeUndefined();
	});
});

describe('findClients', () => {
	it('gives one Client alone, then each part of the page', async () => {
		const { items, hasMore } = await find(answering({ millie: [millie] }), 'millie');

		expect(items.map(({ line }) => line)).toEqual(['Postpartum', 'Visits', 'Care Plan', 'Birth Plan', 'Messages', 'Contract', 'Invoices']);
		expect(items[0]!.href).toBe('/practices/p1/engagements/e1');
		expect(items[2]!.href).toBe('/practices/p1/engagements/e1#care-plan');
		expect(hasMore).toBe(false);
	});

	it('gives several Clients a row each, with where the care stands', async () => {
		const { items } = await find(answering({ mill: [millie, mills, newcomer] }), 'mill');

		expect(items.map(({ name, line, href }) => [name, line, href])).toEqual([
			['Millie Boyd', 'Postpartum', '/practices/p1/engagements/e1'],
			['Rosa Millay', 'Past', '/practices/p1/clients/c2'],
			['Milly Okafor', 'No care yet', '/practices/p1/clients/c3']
		]);
	});

	it('says the given name where that is what matched, and not where the shown name did (#4903)', async () => {
		const camille = client({ givenName: 'Camille', careGroup: 'past' });
		const fetcher = answering({ camille: [camille], 'Camille Boyd': [camille], millie: [camille] });

		for (const words of ['camille', 'Camille Boyd']) {
			const found = await find(fetcher, words);
			expect(found.items[0]).toMatchObject({ name: 'Millie Boyd', line: 'Given name Camille, Past' });
		}
		const shown = await find(fetcher, 'millie');
		expect(shown.items[0]?.line).toBe('Past');
	});

	it('gives no part of a page to a Client with no care', async () => {
		const { items } = await find(answering({ milly: [newcomer] }), 'milly');

		expect(items).toHaveLength(1);
	});

	it('opens the part a word after the name asks for', async () => {
		const { items } = await find(answering({ mill: [millie, mills] }), 'mill visits');

		expect(items.map(({ name, line, href }) => [name, line, href])).toEqual([
			['Millie Boyd', 'Visits', '/practices/p1/engagements/e1#visits'],
			['Rosa Millay', 'Visits', '/practices/p1/clients/c2#visits']
		]);
	});

	it('says when there are more than it shows', async () => {
		const many = Array.from({ length: 9 }, (_, index) => ({ ...millie, clientId: `m${index}` }));

		expect(await find(answering({ m: many }), 'm')).toMatchObject({ items: { length: 8 }, hasMore: true });
		expect(await find(answering({ m: [millie] }, { hasMore: true }), 'm')).toMatchObject({ items: { length: 1 }, hasMore: true });
	});

	it('looks through the Clients on the device with no signal', async () => {
		const { items } = await find(answering({}, { held: [millie, mills] }), 'boyd mil');

		expect(items[0]!.name).toBe('Millie Boyd');
		expect(items.every(({ name }) => name === 'Millie Boyd')).toBe(true);
	});

	it('fails when the service refuses', async () => {
		await expect(find(() => Promise.resolve(jsonResponse({}, 500)), 'millie')).rejects.toThrow('There is a problem with the service');
	});
});
