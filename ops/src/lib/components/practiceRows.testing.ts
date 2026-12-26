import { vi } from 'vitest';
import type { PracticeRow } from '../practices.ts';

export function row(id: string, name: string, changes: Partial<PracticeRow> = {}): PracticeRow {
	return {
		id,
		name,
		signedUpAt: '2026-09-14T15:00:00Z',
		owners: [{ name: 'Renata Alvarez', email: 'renata@example.com' }],
		staffCount: 3,
		stripeConnect: { connected: true, cardPayments: 'active', payouts: 'active', requirementsDue: [] },
		creditsHeld: 12,
		engagementsStarted: 2,
		openFeedback: 0,
		forTesting: false,
		...changes
	};
}

export function answering(...bodies: { status: number; body: unknown }[]) {
	const fetcher = vi.fn<typeof fetch>();
	for (const { status, body } of bodies) {
		fetcher.mockResolvedValueOnce(Response.json(body, { status }));
	}
	return fetcher;
}

export function onePage(...items: unknown[]) {
	return answering({ status: 200, body: { items, hasMore: false } });
}
