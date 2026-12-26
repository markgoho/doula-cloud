import { describe, expect, it } from 'vitest';
import type { CarehoursBalance } from '#lib/bff.generated.js';
import { stillOpenRows, type StillOpenInput } from './stillOpen.js';

const nothing: StillOpenInput = {
	visits: { isUnread: false, upcoming: [] },
	hours: { isUnread: false },
	invoices: { isUnread: false },
	dayOf: (instant) => `day ${instant.slice(8, 10)}`
};

const balance = (kind: CarehoursBalance['kind'], leftMinutes: number): CarehoursBalance => ({
	kind,
	boughtMinutes: 6000,
	usedMinutes: 6000 - leftMinutes,
	leftMinutes,
	overMinutes: 0
});

const owed = (owedCents: number) => ({ owedCents, overdueCents: 0, openCount: 1, overdueCount: 0 });
const billing = (unbilledCents: number) => ({ contractId: 'contract-1', priceCents: 500_000, billedCents: 500_000 - unbilledCents, unbilledCents });

describe('stillOpenRows', () => {
	it('names everything still open, each with where it is dealt with', () => {
		expect(
			stillOpenRows({
				...nothing,
				visits: { isUnread: false, upcoming: [{ scheduledAt: '2026-12-26T02:00:00Z' }] },
				hours: { isUnread: false, value: { balances: [balance('any', 3840)], money: { worthCents: 352_000, paidCents: 0, refundedCents: 0 } } },
				invoices: { isUnread: false, billing: billing(50_000), owed: owed(220_000) }
			})
		).toEqual([
			{ label: 'Visits booked', href: '#visits', value: 'day 26' },
			{ label: 'Unused hours', href: '#hours', value: '64 hours, worth $3,520.00' },
			{ label: 'Not billed yet', href: '#invoices', value: '$500.00' },
			{ label: 'Invoices not paid', href: '#invoices', value: '$2,200.00' }
		]);
	});

	it('leaves out every line with nothing in it', () => {
		expect(stillOpenRows(nothing)).toEqual([]);
		expect(
			stillOpenRows({
				...nothing,
				visits: { isUnread: false, upcoming: [{}] },
				hours: { isUnread: false, value: { balances: [balance('any', 0)] } },
				invoices: { isUnread: false, billing: billing(0), owed: owed(0) }
			})
		).toEqual([]);
	});

	it('counts the Visits and names the soonest, passing over one with no day', () => {
		const upcoming = [{}, { scheduledAt: '2026-12-29T15:00:00Z' }, { scheduledAt: '2026-12-27T15:00:00Z' }];
		expect(stillOpenRows({ ...nothing, visits: { isUnread: false, upcoming } })).toEqual([
			{ label: 'Visits booked', href: '#visits', value: '2, next day 27' }
		]);
	});

	it('says each kind of hours, and no worth where there is none to say', () => {
		const balances = [balance('daytime', 240), balance('overnight', 480)];
		expect(stillOpenRows({ ...nothing, hours: { isUnread: false, value: { balances } } })).toEqual([
			{ label: 'Unused hours', href: '#hours', value: '4 hours daytime, 8 hours overnight' }
		]);
	});

	it('says what could not be read, never that nothing is open', () => {
		const words = "Couldn't be read";
		expect(stillOpenRows({ ...nothing, visits: { isUnread: true, upcoming: [] }, hours: { isUnread: true }, invoices: { isUnread: true } })).toEqual([
			{ label: 'Visits booked', href: '#visits', value: words },
			{ label: 'Unused hours', href: '#hours', value: words },
			{ label: 'Invoices', href: '#invoices', value: words }
		]);
	});
});
