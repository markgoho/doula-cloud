/*
 * The Client's name beside each Engagement a screen has linked to (#2755), so
 * the Engagement record can draw its title while its own read is in flight,
 * when the screen before it drew the name. The Clients list, the Client
 * record's Care cards, Contracts, On call, the Schedule and the Invoices list
 * each write what they list; a cold load has written nothing.
 */
import { SvelteMap } from 'svelte/reactivity';

const names = new SvelteMap<string, string>();

/**
 * Keeps each Engagement's Client name. A row without a name or an Engagement
 * is skipped.
 */
export function rememberRecordNames(rows: Iterable<{ engagementId?: string; name?: string }>): void {
	for (const { engagementId, name } of rows) {
		if (engagementId && name) names.set(engagementId, name);
	}
}

/**
 * The name a screen drew for this Engagement's Client, or nothing.
 */
export function knownName(engagementId: string): string | undefined {
	return names.get(engagementId);
}

/**
 * Forgets every name; for a spec.
 */
export function forgetRecordNames(): void {
	names.clear();
}
