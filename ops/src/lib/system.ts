import { answer, type Outcome } from './act.ts';
import type { StripeView, SystemView, UndeliveredEvents, WebhookRefusals } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';
import { sentAt } from './feedback.ts';

type Instant = string;

export type Refusals = WebhookRefusals;

export type System = SystemView;

export async function readSystem(fetcher: typeof fetch = fetch): Promise<Outcome<System>> {
	const route = 'GET /api/system';
	return answer(route, await fetcher(...routeRequest(route)));
}

const ROUTE_LABELS: Record<string, string> = {
	stripe_platform: 'Stripe platform',
	stripe_connect: 'Stripe Connect',
	stripe_account: 'Stripe account',
	mailgun: 'Mailgun bounces and complaints',
	stedi: 'Stedi clearinghouse'
};

export function routeLabel(route: string): string {
	return ROUTE_LABELS[route] ?? route;
}

export function modeLabel(mode: StripeView['mode']): string {
	if (mode === 'test') return 'Test mode';
	if (mode === 'live') return 'Live mode';
	return 'No Stripe key is set';
}

// An outbox is its table's name: portal_invite_outbox reads "Portal invite".
export function outboxLabel(name: string): string {
	const words = name.replace(/_outbox$/, '').replaceAll('_', ' ');
	return (words.charAt(0).toUpperCase() + words.slice(1)).replace(/\bmfa\b/, 'MFA');
}

export function arrivalLabel(instant: Instant | undefined): string {
	return instant ? sentAt(instant) : 'Nothing yet';
}

export function typeArrivalLabel(instant: Instant | undefined): string {
	return instant ? sentAt(instant) : 'Not seen yet';
}

export function refusalTotal(refusals: Refusals): number {
	return refusals.signature + refusals.livemode + refusals.body + refusals.payload + refusals.other + refusals.failed;
}

function count(n: number, one: string, many: string): string {
	return `${n} ${n === 1 ? one : many}`;
}

// The kinds that happened, in the order an operator acts on them: "2 signature, 1 livemode".
export function refusalBreakdown(refusals: Refusals): string {
	const kinds: [number, string][] = [
		[refusals.livemode, 'livemode'],
		[refusals.signature, 'signature'],
		[refusals.failed, 'handler failed'],
		[refusals.body, 'unreadable'],
		[refusals.payload, 'bad content'],
		[refusals.other, 'other']
	];
	return kinds
		.filter(([n]) => n > 0)
		.map(([n, kind]) => `${n} ${kind}`)
		.join(', ');
}

export function undeliveredLabel(undelivered: UndeliveredEvents): string {
	if (undelivered.atLeast) return `${undelivered.count} or more`;
	return count(undelivered.count, 'event', 'events');
}
