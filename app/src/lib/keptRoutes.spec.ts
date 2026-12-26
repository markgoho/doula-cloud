import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KEPT_ROUTES, MONEY_FIELDS, keptPlace, placeChangedBy, withoutMoney } from './keptRoutes';

const types = readFileSync(fileURLToPath(new URL('bff.generated.ts', import.meta.url)), 'utf8');

/*
 * Every word this product names money by, in a field's name or in a route's.
 */
const MONEY =
	/cents|fee(?!d|l)|owed|overdue|invoice|payment|paid|refund|price|amount|billing|rate(?:s|$)|canpay|credit|balance|payout|claim|superbill|payer|contract/i;

/*
 * About a Contract or a payer, and no amount: where the Contract stands, and who
 * wrote a recommendation for which insurer.
 */
const NO_AMOUNT = new Set(['contract', 'contractStatus', 'hasContract', 'isContractor', 'payerName']);

const bodyOf = (type: string) => new RegExp(String.raw`^export (?:interface ${type} \{\n([\s\S]*?)\n\}|type ${type} =([^;]*);)`, 'm').exec(types);

/**
Every field an answer of this type can carry, however deep, but for what is inside
one that is left out whole.
*/
function fieldsOf(type: string, seen = new Set<string>()): string[] {
	if (seen.has(type)) return [];
	seen.add(type);
	const [, fields, union] = bodyOf(type) ?? [];
	const lines = (fields ?? '')
		.matchAll(/^\t(?<name>\w+)\??: (?<held>.*)$/gm)
		.map(({ groups }) => ({ name: groups!.name!, held: groups!.held! }))
		.toArray();
	const inner = [union ?? '', ...lines.filter(({ name }) => !MONEY_FIELDS.has(name)).map(({ held }) => held)];
	const named = inner.flatMap((text) => text.match(/\b[A-Z]\w+/g) ?? []);
	return [...lines.map(({ name }) => name), ...named.flatMap((name) => fieldsOf(name, seen))];
}

const answerOf = (route: string) => types.split('\n').findLast((line) => line.startsWith(`\t'${route}': `))!.split(': ', 2)[1]!.replace(';', '');

describe('the routes a device keeps', () => {
	it('are these, and a new one is a decision', () => {
		expect(Object.keys(KEPT_ROUTES)).toEqual([
			'GET /api/session',
			'GET /api/staff/session',
			'GET /api/practices/{practiceId}/session',
			'GET /api/practices/{practiceId}/clients',
			'GET /api/practices/{practiceId}/clients/{clientId}',
			'GET /api/practices/{practiceId}/clients/{clientId}/notes',
			'GET /api/practices/{practiceId}/engagements/{engagementId}',
			'GET /api/practices/{practiceId}/engagements/{engagementId}/visits',
			'GET /api/practices/{practiceId}/engagements/{engagementId}/messages',
			'GET /api/practices/{practiceId}/engagements/{engagementId}/on-call',
			'GET /api/practices/{practiceId}/engagements/{engagementId}/handoff-notes',
			'GET /api/practices/{practiceId}/engagements/{engagementId}/visit-assignees',
			'GET /api/practices/{practiceId}/engagements/{engagementId}/plans/{planType}'
		]);
	});

	it('are none about money, and none of the Client portal', () => {
		for (const route of Object.keys(KEPT_ROUTES)) {
			expect(route).not.toMatch(MONEY);
			expect(route).not.toContain('/portal/');
		}
	});

	it.each(Object.keys(KEPT_ROUTES))('%s answers with no field about money that is not left out', (route) => {
		const fields = fieldsOf(answerOf(route));
		expect(fields.length).toBeGreaterThan(2);

		const kept = fields.filter((name) => MONEY.test(name) && !MONEY_FIELDS.has(name) && !NO_AMOUNT.has(name));

		expect(kept).toEqual([]);
	});

	it('names no field that no answer has', () => {
		const fields = new Set(Object.keys(KEPT_ROUTES).flatMap((route) => fieldsOf(answerOf(route))));
		expect([...MONEY_FIELDS].filter((name) => !fields.has(name))).toEqual([]);
	});

	it('have row names that say nothing about a person', () => {
		const names = Object.values(KEPT_ROUTES).flatMap(({ row }) => (typeof row === 'string' ? [row] : Object.values(row)));
		expect([...new Set(names)]).toEqual([
			'person', 'session', 'listed', 'client', 'client-notes', 'record', 'visits', 'messages', 'on-call', 'handoff', 'assignees', 'plan-a', 'plan-b'
		]);
	});
});

describe('withoutMoney', () => {
	it('leaves out every field about money, at any depth, and what the device has no use for', () => {
		const answer = {
			clientName: 'Millie Boyd',
			yourFee: { amountCents: 100 },
			openEngagements: [{ engagementId: 'e-1', feeCents: 100, invoiceStatus: 'open' }],
			attention: 'overdue',
			pictures: [{ staffId: 's-1', version: '1' }]
		};

		expect(withoutMoney(answer)).toEqual({ clientName: 'Millie Boyd', openEngagements: [{ engagementId: 'e-1' }] });
	});

	it('leaves what is not about money as it is', () => {
		const answer = { attention: 'message', notes: undefined, answers: { q: ['a', true] } };
		expect(withoutMoney(answer)).toEqual(answer);
	});
});

const CLIENTS = '/api/practices/p-1/clients';
const ENGAGEMENT = '/api/practices/p-1/engagements/e-1';

describe('keptPlace', () => {
	it.each([
		[ENGAGEMENT, { for: 'engagement', row: 'record', practiceId: 'p-1', engagementId: 'e-1' }],
		[`${ENGAGEMENT}/plans/birth_plan`, { row: 'plan-a', hasNone: true }],
		[`${CLIENTS}/c-1`, { for: 'client', row: 'client', clientId: 'c-1' }],
		[CLIENTS, { for: 'clients', row: 'listed' }],
		[`${CLIENTS}?mine=true`, { for: 'clients', row: 'listed' }],
		[`${CLIENTS}?all=true`, { for: 'clients', row: 'listed' }],
		[`${CLIENTS}?all=true&mine=true`, { for: 'clients', row: 'listed' }],
		['/api/session', { for: 'person', practiceId: '' }]
	])('finds %s', (path, place) => {
		expect(keptPlace(path)).toMatchObject(place);
	});

	it.each([
		[`${ENGAGEMENT}/invoices`],
		[`${ENGAGEMENT}/contract`],
		[`${ENGAGEMENT}/messages?cursor=x`],
		[`${ENGAGEMENT}/plans/another_plan`],
		[`${CLIENTS}?all=true&mine=true&owes=true`],
		[`${CLIENTS}?care=past`],
		['/api/portal/session']
	])('keeps nothing of %s', (path) => {
		expect(keptPlace(path)).toBeUndefined();
	});
});

describe('placeChangedBy', () => {
	it.each([
		[`${ENGAGEMENT}/messages`, `${ENGAGEMENT}/messages`],
		[`${ENGAGEMENT}/visits/v-1/notes`, `${ENGAGEMENT}/visits`],
		[`${ENGAGEMENT}/status`, ENGAGEMENT],
		[CLIENTS, `${CLIENTS}?all=true&mine=true`]
	])('a write to %s changes %s', (written, read) => {
		expect(placeChangedBy(written)?.path).toBe(read);
	});

	it('is nothing for a write the device keeps nothing of', () => {
		expect(placeChangedBy('/api/practices/p-1/settings')).toBeUndefined();
	});
});
