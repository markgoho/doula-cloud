import { describe, expect, it, vi } from 'vitest';
import {
	deletionDates,
	practiceBadge,
	practiceGroups,
	practiceLabel,
	practiceListOf,
	practiceOwnerLine,
	practiceRowFacts,
	practicesHref,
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
	openFeedback: 2,
	forTesting: false
};

const brandNew: PracticeRow = {
	...rooted,
	owners: [],
	staffCount: 0,
	stripeConnect: { connected: false, cardPayments: 'unsupported', payouts: 'unsupported', requirementsDue: [] },
	creditsHeld: 1,
	engagementsStarted: 0,
	foundingGrant: undefined,
	openFeedback: 0,
	forTesting: false
};

describe('practiceLabel', () => {
	it('marks a Practice for testing and leaves another unmarked', () => {
		expect(practiceLabel({ name: 'Rooted', forTesting: true })).toBe('Rooted (for testing)');
		expect(practiceLabel({ name: 'Rooted', forTesting: false })).toBe('Rooted');
	});
});

describe('practiceOwnerLine', () => {
	it('names the one Owner, the first of several, or none', () => {
		expect(practiceOwnerLine({ ...rooted, owners: rooted.owners.slice(0, 1) })).toBe('Renata Alvarez');
		expect(practiceOwnerLine(rooted)).toBe('Renata Alvarez and 1 more');
		expect(practiceOwnerLine(brandNew)).toBe('No Owner');
	});
});

const asked = { requestedAt: '2026-09-15T10:00:00Z', finalizesAt: '2026-10-15T10:00:00Z' } as const;
const pending: PracticeRow = { ...rooted, deletion: { ...asked, standing: 'pending_deletion' } };
const overdue: PracticeRow = { ...rooted, deletion: { ...asked, standing: 'finalize_overdue' } };
const deleted: PracticeRow = { ...rooted, deletion: { ...asked, standing: 'deleted', deletedAt: '2026-10-15T10:05:00Z' } };

describe('practiceGroups', () => {
	it('states a Practice by what each fact is about', () => {
		expect(practiceGroups({ ...rooted, owners: rooted.owners.slice(0, 1), source: 'a referral' })).toEqual([
			{
				heading: 'Owner',
				rows: [
					{ label: 'Name', value: 'Renata Alvarez' },
					{ label: 'Email', value: 'renata@example.com' },
					{ label: 'Staff', value: '3' }
				]
			},
			{
				heading: 'Credits',
				rows: [
					{ label: 'Held', value: '12' },
					{ label: 'Engagements started', value: '2' },
					{ label: 'Founding grant', value: '9 Credits, given by Mark Goho on September 15, 2026' }
				]
			},
			{
				heading: 'Stripe',
				rows: [
					{ label: 'Card payments', value: 'Active' },
					{ label: 'Payouts', value: 'Pending' },
					{ label: 'Still due', value: 'external_account, business_profile.url' },
					{ label: 'Updated', value: 'September 15, 2026' }
				]
			},
			{
				heading: 'Signup',
				rows: [
					{ label: 'Signed up', value: 'September 14, 2026' },
					{ label: 'Source', value: 'a referral' }
				]
			}
		]);
	});

	it('names each of several Owners', () => {
		expect(practiceGroups(rooted)[0]).toEqual({
			heading: 'Owners',
			rows: [
				{ label: 'Renata Alvarez', value: 'renata@example.com' },
				{ label: 'Ada Bell', value: 'ada@example.com' },
				{ label: 'Staff', value: '3' }
			]
		});
	});

	it('says what a new Practice does not have yet, and dates its signup in New York', () => {
		const [owner, held, stripe, signup] = practiceGroups({ ...brandNew, signedUpAt: '2026-09-15T02:00:00Z' });

		expect(owner?.rows[0]).toEqual({ label: 'Name', value: 'No Owner' });
		expect(held?.rows[2]).toEqual({ label: 'Founding grant', value: 'Not given' });
		expect(stripe?.rows).toEqual([{ label: 'Card payments', value: 'Not connected' }]);
		expect(signup?.rows).toEqual([{ label: 'Signed up', value: 'September 14, 2026' }]);
	});

	it('leaves out what Stripe says nothing of, and says when a grant was given before ops', () => {
		const groups = practiceGroups({
			...rooted,
			stripeConnect: { ...rooted.stripeConnect, requirementsDue: [], updatedAt: undefined },
			foundingGrant: { credits: 6, givenAt: '2026-09-15T10:00:00Z' }
		});

		expect(groups[2]?.rows.map((row) => row.label)).toEqual(['Card payments', 'Payouts']);
		expect(groups[1]?.rows[2]?.value).toBe('6 Credits, given on September 15, 2026, before ops recorded who gave it');
	});
});

describe('practiceRowFacts', () => {
	it('says the Owner, the Staff and the Credits, and for testing last', () => {
		expect(practiceRowFacts(rooted)).toEqual(['Renata Alvarez and 1 more', '3 Staff', '12 Credits']);
		expect(practiceRowFacts({ ...brandNew, staffCount: 1, forTesting: true })).toEqual(['No Owner', '1 Staff member', '1 Credit', 'For testing']);
	});

	it('says where a Deletion stands in place of the Credits', () => {
		expect(practiceRowFacts(pending)[2]).toBe('Finalizes October 15, 2026');
		expect(practiceRowFacts(overdue)[2]).toBe('Overdue: was due to finalize October 15, 2026');
		expect(practiceRowFacts(deleted)[2]).toBe('Deleted October 15, 2026');
		expect(practiceRowFacts({ ...rooted, deletion: { ...asked, standing: 'deleted' } })[2]).toBe('Deleted');
	});
});

describe('deletionDates', () => {
	it('says when a Deletion was asked for until it is done', () => {
		expect(deletionDates(rooted)).toEqual([]);
		expect(deletionDates(pending)).toEqual(['Asked for September 15, 2026', 'Finalizes October 15, 2026']);
		expect(deletionDates(deleted)).toEqual(['Deleted October 15, 2026']);
	});
});

describe('practiceBadge', () => {
	it('badges the most urgent need only, and nothing on a deleted Practice', () => {
		expect(practiceBadge({ ...rooted, openFeedback: 0 })).toBeUndefined();
		expect(practiceBadge(rooted)).toEqual({ label: '2 open Feedback', variant: 'accent' });
		expect(practiceBadge(pending)).toEqual({ label: 'Deletion asked for', variant: 'warning' });
		expect(practiceBadge(overdue)).toEqual({ label: 'Deletion asked for', variant: 'error' });
		expect(practiceBadge({ ...deleted, openFeedback: 0 })).toBeUndefined();
	});
});

describe('the list in the address', () => {
	it.each([
		['', 'live'],
		['?show=dormant', 'dormant'],
		['?show=deleted', 'deleted'],
		['?show=nonsense', 'live']
	] as const)('reads %s as %s', (search, kind) => {
		expect(practiceListOf(new URL(`https://ops.doula.cloud/practices${search}`))).toBe(kind);
	});

	it('writes each list’s own address', () => {
		expect(practicesHref('live')).toBe('/practices');
		expect(practicesHref('deleted')).toBe('/practices?show=deleted');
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
