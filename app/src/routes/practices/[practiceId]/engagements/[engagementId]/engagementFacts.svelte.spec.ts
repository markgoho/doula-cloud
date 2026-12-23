import { describe, expect, it, vi } from 'vitest';
import type { EngagementSummary } from '#lib/engagementDetail.js';
import { EngagementFacts, type EngagementChange, type EngagementSection } from './engagementFacts.svelte.js';
import { detail } from './page.fixture.js';

const SECTIONS: readonly EngagementSection[] = [
	'activity',
	'attachmentPreviews',
	'doulaFees',
	'hours',
	'invoices',
	'medicaidBlock',
	'messages',
	'offers',
	'onCall',
	'owed',
	'rates',
	'roster',
	'superbills',
	'visitRequests',
	'visits'
];

const active: EngagementSummary = { ...detail, status: 'active', birthOutcome: undefined };
const intake: EngagementSummary = { ...detail, status: 'intake' };

interface SetupOptions {
	opened?: EngagementSummary;
	fresh?: () => Promise<EngagementSummary>;
	read?: (section: EngagementSection) => unknown;
}

function setup({ opened = active, fresh, read }: SetupOptions = {}) {
	const read_: (EngagementSection | 'engagement')[] = [];
	const facts = new EngagementFacts(
		() => opened,
		() => {
			read_.push('engagement');
			return fresh ? fresh() : Promise.resolve(opened);
		}
	);
	facts.reads(
		Object.fromEntries(
			SECTIONS.map((section) => [
				section,
				() => {
					read_.push(section);
					return read?.(section);
				}
			])
		)
	);
	return { facts, read: read_ };
}

const RULES: [EngagementChange, (EngagementSection | 'engagement')[]][] = [
	['statusChanged', ['engagement', 'visits', 'hours', 'onCall', 'doulaFees', 'offers', 'roster', 'visitRequests', 'activity']],
	['birthOutcomeRecorded', ['engagement', 'visits', 'onCall', 'activity']],
	['kindChanged', ['engagement', 'onCall', 'hours', 'activity']],
	['dueDateChanged', ['onCall', 'activity']],
	['doulaAttached', ['onCall', 'visits', 'activity']],
	['doulaTakenOff', ['visits', 'hours', 'onCall', 'doulaFees', 'roster', 'activity']],
	['coverArranged', ['onCall', 'engagement', 'visits', 'offers', 'activity']],
	['onCallChanged', ['onCall', 'activity']],
	['visitAdded', ['visits', 'hours', 'engagement', 'onCall', 'activity']],
	['visitMoved', ['visits', 'hours', 'activity']],
	['visitChanged', ['visits', 'hours', 'activity']],
	['visitHoursChanged', ['hours', 'visits', 'activity']],
	['visitReassigned', ['visits', 'hours', 'engagement', 'onCall', 'activity']],
	['visitRequestAnswered', ['visits', 'hours', 'engagement', 'onCall', 'visitRequests', 'activity']],
	['visitRequestReplied', ['messages', 'visitRequests', 'activity']],
	['visitRequestMovedOn', ['visitRequests']],
	['visitListChanged', ['visits', 'activity']],
	['visitListMovedOn', ['visits']],
	['messageSent', ['attachmentPreviews']],
	['portalInviteSent', ['activity']],
	['planChanged', ['activity']],
	['contractChanged', ['activity']],
	['contractVoided', ['rates', 'invoices', 'hours', 'activity']],
	['invoiceRaised', ['owed', 'activity']],
	['paymentChanged', ['invoices', 'hours', 'superbills', 'activity']],
	['invoiceClosed', ['invoices', 'activity']],
	['doulaFeeChanged', ['doulaFees', 'activity']],
	['offerChanged', ['offers', 'activity']],
	['payerChanged', ['medicaidBlock', 'activity']],
	['superbillVoided', ['activity']]
];

describe('what each write on an Engagement makes stale', () => {
	it.each(RULES)('%s', async (change, stale) => {
		const { facts, read } = setup();

		await facts.changed(change);

		expect(read).toEqual(stale);
	});

	it.each<EngagementChange>(['visitMoved'])('reads the Engagement again after %s while it is at intake', async (change) => {
		const { facts, read } = setup({ opened: intake });

		await facts.changed(change);

		expect(read).toEqual(['visits', 'hours', 'engagement', 'activity']);
	});

	it('skips a section nothing has registered', async () => {
		const facts = new EngagementFacts(() => active, () => Promise.resolve(active));

		await expect(facts.changed('visitChanged')).resolves.toBeUndefined();
	});

	it.each(RULES)('never reports %s as failed when a read after it fails', async (change) => {
		const { facts } = setup({
			fresh: () => Promise.reject(new Error('no connection')),
			read: () => {
				throw new Error('no connection');
			}
		});

		await expect(facts.changed(change)).resolves.toBeUndefined();
	});

	it('resolves once the first section is read, with the rest still out', async () => {
		const { facts } = setup({ read: (section) => (section === 'activity' ? new Promise(() => {}) : undefined) });

		await expect(facts.changed('offerChanged')).resolves.toBeUndefined();
	});
});

describe('the Engagement\'s current facts', () => {
	it('answers with the Engagement as opened until a write', () => {
		const { facts } = setup();

		expect(facts.current).toEqual(active);
		expect(facts.opened).toBe(active);
	});

	it('takes what a write answered, and leaves the Engagement as opened alone', async () => {
		const { facts } = setup();

		await facts.changed('dueDateChanged', { dueDate: '2027-05-01' });

		expect(facts.current.dueDate).toBe('2027-05-01');
		expect(facts.opened.dueDate).toBe(active.dueDate);
	});

	it('keeps what a write answered when the read behind it fails', async () => {
		const { facts } = setup({ fresh: () => Promise.reject(new Error('no connection')) });

		await facts.changed('statusChanged', { status: 'completed' });

		expect(facts.current.status).toBe('completed');
	});

	it('takes the rest from the read behind the write, a cleared value included', async () => {
		const { facts } = setup({ fresh: () => Promise.resolve({ ...active, dueDate: undefined, doulas: [] }) });

		await facts.changed('statusChanged', { status: 'completed' });

		expect(facts.current).toMatchObject({ status: 'completed', doulas: [] });
		expect(facts.current.dueDate).toBeUndefined();
	});

	it('keeps a later write over an earlier read still out', async () => {
		const answer = Promise.withResolvers<EngagementSummary>();
		const { facts } = setup({ fresh: () => answer.promise });

		const first = facts.changed('statusChanged', { status: 'completed' });
		await facts.changed('dueDateChanged', { dueDate: '2027-05-01' });
		answer.resolve(active);
		await first;

		expect(facts.current).toMatchObject({ status: 'completed', dueDate: '2027-05-01' });
	});

	it('drops a read that a later one has replaced', async () => {
		const stale = Promise.withResolvers<EngagementSummary>();
		const fresh = vi
			.fn<() => Promise<EngagementSummary>>()
			.mockReturnValueOnce(stale.promise)
			.mockResolvedValue({ ...active, canAttachSelf: true, doulas: [] });
		const { facts } = setup({ fresh });

		const first = facts.changed('statusChanged');
		await facts.changed('birthOutcomeRecorded');
		stale.resolve({ ...active, canAttachSelf: false });
		await first;

		expect(facts.current.canAttachSelf).toBe(true);
	});
});
