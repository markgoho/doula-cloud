import { describe, expect, it } from 'vitest';
import { feeParts, invoiceSteps, remindersAfter } from './invoiceSteps.js';
import { openInvoice } from '#testing/openInvoice.js';
import type { Invoice } from './invoice.js';

const now = new Date('2026-11-10T15:00:00Z');
const steps = (invoice: Partial<Invoice>, canAct = true) => invoiceSteps({ ...openInvoice, ...invoice }, { timeZone: 'America/New_York', canAct, now });
const said = (invoice: Partial<Invoice>, canAct = true) => steps(invoice, canAct).map(({ dayWords, label, state }) => `${dayWords} ${label} (${state})`);

const before = { timing: 'before', on: '2026-11-28', state: 'on' } as const;
const after = { timing: 'after', on: '2026-12-04', state: 'off' } as const;

describe('invoiceSteps', () => {
	it('runs from the day it was sent to the day it is due', () => {
		expect(said({})).toEqual(['Nov 1 Sent (done)', 'Dec 1 Due (next)']);
	});

	it('names who sent it, and says when it was due once it is late', () => {
		expect(said({ sent: { at: '2026-11-01T15:00:00Z', by: 'Dee Whitlock' }, dueOn: '2026-11-05', daysOverdue: 5 })).toEqual(['Nov 1 Sent by Dee Whitlock (done)', 'Nov 5 Was due (late)']);
	});

	it('puts each reminder on its day, with a switch for whoever may turn it', () => {
		expect(said({ reminders: [before, after] })).toEqual(['Nov 1 Sent (done)', 'Nov 28 Reminder (next)', 'Dec 1 Due (next)', 'Dec 4 Email a reminder, if unpaid (off)']);
		expect(steps({ reminders: [before, after] }).map(({ timing }) => timing)).toEqual([undefined, 'before', undefined, 'after']);
	});

	it.each([
		{ why: 'a reader who may not', invoice: {}, canAct: false },
		{ why: 'a payment on its way', invoice: { paymentProcessing: true }, canAct: true }
	])('gives $why no switch, and no reminder that is off', ({ invoice, canAct }) => {
		const drawn = steps({ reminders: [before, after], canRemind: true, ...invoice }, canAct);

		expect(drawn.map(({ key }) => key)).toEqual(['sent', 'before', 'due']);
		expect(drawn.every(({ timing }) => timing === undefined)).toBe(true);
	});

	it.each([
		['stopped', 'Reminder stopped', 'off'],
		['not_sent', 'Reminder not sent', 'off'],
		['queued', 'Reminder on its way', 'done'],
		['sent', 'Reminder sent', 'done'],
		['not_delivered', 'Reminder not delivered', 'off']
	] as const)('says what became of a reminder that is %s', (state, label, drawn) => {
		expect(steps({ reminders: [{ ...after, state }] }).find(({ key }) => key === 'after')).toMatchObject({ label, state: drawn });
	});

	it('names the last reminder sent by hand, and what became of it', () => {
		const reminded = { at: '2026-11-09T15:00:00Z', by: 'Dee Whitlock', delivery: 'not_delivered' } as const;

		expect(said({ reminded })[1]).toBe("Nov 9 Reminded by Dee Whitlock, didn't arrive (done)");
		expect(said({ reminded: { ...reminded, delivery: 'sent' } })[1]).toBe('Nov 9 Reminded by Dee Whitlock (done)');
	});

	it('offers one today where one may be sent', () => {
		expect(steps({ canRemind: true })[1]).toMatchObject({ dayWords: 'Today', label: 'Remind now', isRemindNow: true });
	});

	it.each([
		[{ activePaymentKind: 'stripe' }, 'Paid by card'],
		[{ activePaymentKind: 'manual', activePaymentMethod: 'check' }, 'Paid by check'],
		[{ activePaymentKind: 'manual', activePaymentMethod: 'other' }, 'Paid'],
		[{}, 'Paid']
	] as const)('ends on the day it was paid: %o', (payment, label) => {
		expect(steps({ status: 'paid', paidOn: '2026-11-08', reminders: [before], ...payment }).map((step) => step.label)).toEqual(['Sent', label]);
	});

	it('keeps the due day of one paid late, and none of one that is void', () => {
		expect(said({ status: 'paid', dueOn: '2026-11-05', paidOn: '2026-11-08' })).toEqual(['Nov 1 Sent (done)', 'Nov 5 Due (done)', 'Nov 8 Paid (paid)']);
		expect(said({ status: 'void' })).toEqual(['Nov 1 Sent (done)']);
	});
});

describe('remindersAfter', () => {
	it('turns one on or off and leaves the other', () => {
		expect(remindersAfter({ reminders: [before, after] }, 'after', true)).toEqual(['before', 'after']);
		expect(remindersAfter({ reminders: [before, { ...after, state: 'on' }] }, 'after', false)).toEqual(['before']);
		expect(remindersAfter({}, 'before', true)).toEqual(['before']);
	});
});

describe('feeParts', () => {
	it('shares the price into what became of each part, less another Contract and the parts that are nothing', () => {
		const invoices: Invoice[] = [
			{ ...openInvoice, status: 'paid', amountCents: 60_000, refundedCents: 10_000 },
			{ ...openInvoice, amountCents: 5000 },
			{ ...openInvoice, amountCents: 7000, daysOverdue: 2 },
			{ ...openInvoice, amountCents: 1000, daysOverdue: 2, paymentProcessing: true },
			{ ...openInvoice, amountCents: 3000, status: 'uncollectible' },
			{ ...openInvoice, amountCents: 90_000, status: 'void' },
			{ ...openInvoice, amountCents: 90_000, contractId: 'contract-0' }
		];

		expect(feeParts(invoices, { contractId: 'contract-1', priceCents: 100_000, billedCents: 76_000, unbilledCents: 24_000 }).map(({ words }) => words)).toEqual([
			'Paid $500',
			'Refunded $100',
			'Overdue $70',
			'Owed $60',
			'Written off $30',
			'Left to bill $240'
		]);
		expect(feeParts([], { contractId: 'contract-1', priceCents: 100, billedCents: 100, unbilledCents: 0 })).toEqual([]);
	});
});
