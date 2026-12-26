import type { GetRoute } from './bffRoute.js';

/*
 * Which of the BFF's answers a device may keep to read with no signal (#1931,
 * ADR-0059). A route that is not named here is never kept, and no route about
 * money is named (`keptRoutes.spec.ts`).
 */

/**
Whose answer it is, which says what deletes it: one Engagement's; a Client's,
kept under each of their Engagements on the device; the Clients list, kept a
Client at a time; or the Practice's and the person's, which go with the last
Engagement of that Practice.
*/
export type KeptFor = 'engagement' | 'client' | 'clients' | 'practice' | 'person';

interface KeptRoute {
	for: KeptFor;
	/**
	 * The row's name on the device. Anyone with the device can read it, so it
	 * says nothing about a person: `plan-a`, not whose plan it is.
	 */
	row: string | Readonly<Record<string, string>>;
	/**
	 * A 404 here says there is none yet, and is kept as that answer.
	 */
	hasNone?: true;
}

const ENGAGEMENT = 'GET /api/practices/{practiceId}/engagements/{engagementId}';
const CLIENT = 'GET /api/practices/{practiceId}/clients/{clientId}';

export const KEPT_ROUTES = {
	'GET /api/session': { for: 'person', row: 'person' },
	'GET /api/staff/session': { for: 'person', row: 'person' },
	'GET /api/practices/{practiceId}/session': { for: 'practice', row: 'session' },
	'GET /api/practices/{practiceId}/clients': { for: 'clients', row: 'listed' },
	[CLIENT]: { for: 'client', row: 'client' },
	[`${CLIENT}/notes`]: { for: 'client', row: 'client-notes' },
	[ENGAGEMENT]: { for: 'engagement', row: 'record' },
	[`${ENGAGEMENT}/visits`]: { for: 'engagement', row: 'visits' },
	[`${ENGAGEMENT}/messages`]: { for: 'engagement', row: 'messages' },
	[`${ENGAGEMENT}/on-call`]: { for: 'engagement', row: 'on-call' },
	[`${ENGAGEMENT}/handoff-notes`]: { for: 'engagement', row: 'handoff' },
	[`${ENGAGEMENT}/visit-assignees`]: { for: 'engagement', row: 'assignees' },
	'GET /api/practices/{practiceId}/engagements/{engagementId}/plans/{planType}': {
		for: 'engagement',
		row: { birth_plan: 'plan-a', care_plan: 'plan-b' },
		hasNone: true
	}
} as const satisfies Partial<Record<GetRoute, KeptRoute>>;

/**
Every field about money in an answer that is kept. Money is never read with no
signal (ADR-0059), so these are left out of what is kept. `keptRoutes.spec.ts`
reads the BFF's types and fails on a new one that is not here.
*/
export const MONEY_FIELDS: ReadonlySet<string> = new Set([
	'billingMode',
	'clientsCanPay',
	'daysOverdue',
	'feeCents',
	'hasDoulaFees',
	'hasInvoices',
	'invoiceAmountCents',
	'invoiceStatus',
	'oldestOverdueDays',
	'overdueCents',
	'owed',
	'owedCents',
	'owedDueAt',
	'owedInvoiceCount',
	'paymentProcessing',
	'refundedCents',
	'yourFee'
]);

/*
 * What the device has no use for: pictures, which are not kept, and what the
 * person's own account screen shows of them.
 */
const NOT_KEPT = new Set(['pictures', 'pictureVersion', 'npi', 'certification']);

/**
The answer with everything about money left out of it.
*/
export function withoutMoney(value: unknown): unknown {
	if (Array.isArray(value)) return value.map((each) => withoutMoney(each));
	if (typeof value !== 'object' || value === null) return value;
	return Object.fromEntries(
		Object.entries(value)
			.filter(([name, each]) => !(name === 'attention' && each === 'overdue') && !MONEY_FIELDS.has(name) && !NOT_KEPT.has(name))
			.map(([name, each]) => [name, withoutMoney(each)])
	);
}

/**
One read that may be kept: which it is, and of what.
*/
export interface KeptPlace {
	path: string;
	for: KeptFor;
	row: string;
	hasNone: boolean;
	practiceId: string;
	engagementId: string;
	clientId: string;
}

/*
 * What the Clients screen asks for as a Doula arrives on "You", and with nothing
 * narrowed; the BFF's read-ahead sends the first without the past.
 */
const YOUR_CLIENTS = '?all=true&mine=true';
const KEPT_LISTS = new Set([YOUR_CLIENTS, '?all=true', '?mine=true']);

const matchers = Object.entries<KeptRoute>(KEPT_ROUTES).map(([route, kept]) => ({
	kept,
	pattern: new RegExp(`^${route.slice('GET '.length).replaceAll(/\{(\w+)\}/g, '(?<$1>[^/]+)')}$`)
}));

/**
Where the answer to a GET of `path` is kept, or undefined for one that is not. A
later page and a filtered list are not: only the Clients list of everyone and "You"
are, since every Client on the device is in both.
*/
export function keptPlace(path: string): KeptPlace | undefined {
	const { pathname: address, search: query } = new URL(path, 'https://device.invalid');
	for (const { kept, pattern } of matchers) {
		const found = pattern.exec(address);
		if (found === null) continue;
		const canFilter = kept.for === 'clients' && KEPT_LISTS.has(query);
		if (query !== '' && !canFilter) return undefined;
		const { practiceId = '', engagementId = '', clientId = '', planType = '' } = found.groups ?? {};
		const row = typeof kept.row === 'string' ? kept.row : kept.row[planType];
		return row === undefined
			? undefined
			: { path, for: kept.for, row, hasNone: kept.hasNone ?? false, practiceId, engagementId, clientId };
	}
	return undefined;
}

/**
The read whose answer a write to `path` changes: the nearest one that is kept and
that the write's own address stands under.
*/
export function placeChangedBy(path: string): KeptPlace | undefined {
	let address = path.split('?', 1).join('');
	while (address.includes('/')) {
		const place = keptPlace(address);
		if (place !== undefined) return place.for === 'clients' ? keptPlace(`${address}${YOUR_CLIENTS}`) : place;
		address = address.slice(0, address.lastIndexOf('/'));
	}
	return undefined;
}
