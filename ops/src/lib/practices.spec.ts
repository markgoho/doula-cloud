/* eslint-disable unicorn/no-null -- doula-ops answers null for a field with nothing in it */
import { describe, expect, it, vi } from 'vitest';
import {
	practiceBadge,
	practiceFacts,
	practiceLabel,
	practiceNeeds,
	practiceOwnerLine,
	practiceRowStatus,
	readPracticeListings,
	readPractices,
	type PracticeRow
} from './practices.ts';

function answering(status: number, body?: unknown) {
	return vi.fn<typeof fetch>(
		async () => new Response(body === undefined ? undefined : JSON.stringify(body), { status })
	);
}

const rooted: PracticeRow = {
	id: 'p-1',
	name: 'Rooted Birth Collective',
	signedUpAt: '2026-09-14T15:00:00Z',
	owners: [
		{ name: 'Renata Alvarez', email: 'renata@example.com' },
		{ name: 'Ada Bell', email: 'ada@example.com' }
	],
	staffCount: 3,
	stripeConnect: {
		connected: true,
		cardPayments: 'active',
		payouts: 'pending',
		requirementsDue: ['external_account', 'business_profile.url'],
		updatedAt: '2026-09-15T10:00:00Z'
	},
	creditsHeld: 12,
	engagementsStarted: 2,
	foundingGrant: { credits: 9, givenBy: 'Mark Goho', givenAt: '2026-09-15T10:00:00Z' },
	deletion: null,
	source: null,
	openFeedback: 2,
	forTesting: false
};

const brandNew: PracticeRow = {
	...rooted,
	owners: [],
	staffCount: 0,
	stripeConnect: { connected: false, cardPayments: 'unsupported', payouts: 'unsupported', requirementsDue: [], updatedAt: null },
	creditsHeld: 1,
	engagementsStarted: 0,
	foundingGrant: null,
	openFeedback: 0,
	forTesting: false
};

describe('practiceLabel', () => {
	it('marks a Practice for testing and leaves another unmarked', () => {
		expect(practiceLabel({ name: 'Rooted', forTesting: true })).toBe('Rooted (for testing)');
		expect(practiceLabel({ name: 'Rooted', forTesting: false })).toBe('Rooted');
	});
});

describe('practiceNeeds', () => {
	const asked = { requestedAt: '2026-12-01T10:00:00Z', finalizesAt: '2026-12-31T10:00:00Z', deletedAt: null } as const;

	it('names nothing for a Practice that needs nobody', () => {
		expect(practiceNeeds({ ...rooted, openFeedback: 0 })).toEqual([]);
	});

	it('names a deletion asked for and open Feedback', () => {
		const needy = { ...brandNew, openFeedback: 3, deletion: { standing: 'pending_deletion', ...asked } } as const;

		expect(practiceNeeds(needy)).toEqual([
			{ label: 'Deletion asked for', variant: 'warning' },
			{ label: '3 open Feedback', variant: 'accent' }
		]);
	});

	it('marks a deletion past its finalize date as an error', () => {
		const overdue = { ...rooted, openFeedback: 0, deletion: { standing: 'finalize_overdue', ...asked } } as const;

		expect(practiceNeeds(overdue)).toEqual([{ label: 'Deletion asked for', variant: 'error' }]);
	});
});

describe('practiceOwnerLine', () => {
	it('names the one Owner, the first of several, or none', () => {
		expect(practiceOwnerLine({ ...rooted, owners: rooted.owners.slice(0, 1) })).toBe('Renata Alvarez');
		expect(practiceOwnerLine(rooted)).toBe('Renata Alvarez and 1 more');
		expect(practiceOwnerLine(brandNew)).toBe('No Owner');
	});
});

describe('practiceFacts', () => {
	it('states a Practice by the facts a value alone does not say, and leaves out what says nothing', () => {
		expect(practiceFacts(rooted)).toEqual([
			{ label: 'Signed up', value: 'September 14, 2026' },
			{ label: 'Owner', avatar: { name: 'Renata Alvarez' }, value: 'Renata Alvarez, renata@example.com' },
			{ label: 'Owner', avatar: { name: 'Ada Bell' }, value: 'Ada Bell, ada@example.com' },
			{ label: 'Staff', icon: 'users', value: '3 Staff' },
			{
				label: 'Stripe Connect',
				icon: 'credit-card',
				value: 'Card payments active, payouts pending. Still due: external_account, business_profile.url. Updated September 15, 2026',
				tone: 'attention'
			},
			{ label: 'Credits held', icon: 'coins', value: '12 Credits' },
			{ label: 'Engagements started', icon: 'handshake', value: '2 Engagements started' },
			{ label: 'Founding grant', value: '9 Credits, given by Mark Goho on September 15, 2026' },
			{ label: 'Open Feedback', icon: 'chat-circle', value: '2 open Feedback', tone: 'attention' }
		]);
	});

	it('dates a sign-up by the day it was in New York, not in UTC', () => {
		const lateEvening = { ...brandNew, signedUpAt: '2026-09-15T02:00:00Z' };

		expect(practiceFacts(lateEvening)[0]).toEqual({ label: 'Signed up', value: 'September 14, 2026' });
	});

	it('says what a new Practice does not have yet', () => {
		const facts = Object.fromEntries(practiceFacts(brandNew).map((fact) => [fact.label, fact.value]));

		expect(facts['Owner']).toBe('No Owner');
		expect(facts['Staff']).toBe('0 Staff');
		expect(facts['Stripe Connect']).toBe('Not connected to Stripe');
		expect(facts['Credits held']).toBe('1 Credit');
		expect(facts['Engagements started']).toBe('No Engagements started');
		expect(facts['Founding grant']).toBe('Not given');
		expect(facts['Open Feedback']).toBe('No open Feedback');
		expect(facts['Deletion']).toBeUndefined();
	});

	it('names one Engagement, one Staff member, a connected account with nothing due, and a grant given before ops', () => {
		const facts = Object.fromEntries(
			practiceFacts({
				...rooted,
				owners: rooted.owners.slice(0, 1),
				staffCount: 1,
				engagementsStarted: 1,
				source: 'a referral',
				stripeConnect: { ...rooted.stripeConnect, requirementsDue: [], updatedAt: null },
				foundingGrant: { credits: 6, givenBy: null, givenAt: '2026-09-15T10:00:00Z' }
			}).map((fact) => [fact.label, fact.value])
		);

		expect(facts['Owner']).toBe('Renata Alvarez, renata@example.com');
		expect(facts['Staff']).toBe('1 Staff member');
		expect(facts['Engagements started']).toBe('1 Engagement started');
		expect(facts['Source']).toBe('a referral');
		expect(facts['Stripe Connect']).toBe('Card payments active, payouts pending');
		expect(facts['Founding grant']).toBe('6 Credits, given on September 15, 2026, before ops recorded who gave it');
	});

	it('states a Deletion in its window, one past its date, and a finalized one, toned by what it asks', () => {
		const asked = { requestedAt: '2026-09-15T10:00:00Z', finalizesAt: '2026-10-15T10:00:00Z' };
		const pending = practiceFacts({ ...rooted, deletion: { ...asked, standing: 'pending_deletion', deletedAt: null } });
		const overdue = practiceFacts({ ...rooted, deletion: { ...asked, standing: 'finalize_overdue', deletedAt: null } });
		const deleted = practiceFacts({ ...rooted, deletion: { ...asked, standing: 'deleted', deletedAt: '2026-10-15T10:05:00Z' } });

		expect(pending).toContainEqual({
			label: 'Deletion',
			icon: 'calendar-x',
			value: 'Asked for September 15, 2026. Finalizes October 15, 2026',
			tone: 'attention'
		});
		expect(overdue).toContainEqual({
			label: 'Deletion',
			icon: 'calendar-x',
			value: 'Asked for September 15, 2026. Overdue: was due to finalize October 15, 2026',
			tone: 'overdue'
		});
		expect(deleted).toContainEqual({ label: 'Deletion', icon: 'calendar-x', value: 'Deleted October 15, 2026', tone: undefined });
	});

	it('says a deleted Practice is deleted when the BFF names no date', () => {
		const asked = { requestedAt: '2026-09-15T10:00:00Z', finalizesAt: '2026-10-15T10:00:00Z' };
		// eslint-disable-next-line unicorn/no-null -- the BFF answers null for a deletion date it has not recorded
		const facts = practiceFacts({ ...rooted, deletion: { ...asked, standing: 'deleted', deletedAt: null } });

		expect(facts).toContainEqual({ label: 'Deletion', icon: 'calendar-x', value: 'Deleted', tone: undefined });
	});
});

describe('practiceRowStatus and practiceBadge', () => {
	it('says the Owner and the Staff, and for testing last', () => {
		expect(practiceRowStatus(rooted)).toBe('Renata Alvarez and 1 more, 3 Staff');
		expect(practiceRowStatus({ ...rooted, forTesting: true, staffCount: 1 })).toBe('Renata Alvarez and 1 more, 1 Staff member, For testing');
	});

	it('badges the most urgent need only', () => {
		expect(practiceBadge({ ...rooted, openFeedback: 0 })).toBeUndefined();
		expect(practiceBadge(rooted)).toEqual({ label: '2 open Feedback', variant: 'accent' });
	});
});

describe('readPracticeListings', () => {
	it('draws a live Practice with its acts, a deleted one without, and a dormant one from its own read', async () => {
		const page = { items: [rooted], hasMore: false };
		const dormant = { id: 'q-1', name: 'Quiet', signedUpAt: '2023-05-01T14:00:00Z', balance: 1, lastContactAt: null, forTesting: false };

		const liveRead = await readPracticeListings('live', undefined, answering(200, page));
		const deletedRead = await readPracticeListings('deleted', undefined, answering(200, page));
		const dormantRead = await readPracticeListings('dormant', undefined, answering(200, { items: [dormant], hasMore: false }));

		expect(liveRead).toMatchObject({ kind: 'ok', value: { items: [{ id: 'p-1', live: rooted }] } });
		expect(deletedRead).toMatchObject({ kind: 'ok', value: { items: [{ id: 'p-1', live: undefined }] } });
		expect(dormantRead).toMatchObject({ kind: 'ok', value: { items: [{ id: 'q-1', status: '1 Credit' }] } });
	});

	it('passes a refusal on', async () => {
		expect(await readPracticeListings('live', undefined, answering(401, { message: 'ended' }))).toEqual({ kind: 'signed-out' });
	});
});

describe('readPractices', () => {
	const page = { items: [rooted], hasMore: true, nextCursor: 'c-2' };

	it('reads the first page of the live list', async () => {
		const fetcher = answering(200, page);

		expect(await readPractices('live', undefined, fetcher)).toEqual({ kind: 'ok', value: page });
		expect(fetcher).toHaveBeenCalledWith('/api/practices', { credentials: 'include' });
	});

	it('reads a later page of the Deleted list', async () => {
		const fetcher = answering(200, { items: [], hasMore: false });

		await readPractices('deleted', 'c 2', fetcher);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/deleted?cursor=c%202', { credentials: 'include' });
	});

	it('names an ended session', async () => {
		expect(await readPractices('live', undefined, answering(401, { message: 'ended' }))).toEqual({ kind: 'signed-out' });
	});
});
