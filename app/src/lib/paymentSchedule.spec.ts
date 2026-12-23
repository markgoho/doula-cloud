import { describe, expect, it, vi } from 'vitest';
import type { EngagementSummary } from './engagementDetail.js';
import { CONNECTION_PROBLEM, RefusalError } from './formErrors.js';
import {
	blankPart,
	createPaymentSchedule,
	equalParts,
	heldSchedule,
	holdSchedule,
	scheduleDueDate,
	scheduleErrors,
	scheduleRefusals,
	scheduledInvoices,
	scheduledInvoiceText,
	whatTheClientGets,
	type SchedulePart
} from './paymentSchedule.js';
import { jsonResponse } from './testResponse.js';

const dated = (amount: string, dueOn = '2099-01-05'): SchedulePart => ({ ...blankPart(), amount, dueOn });
const byWeek = (amount: string, week: string): SchedulePart => ({ ...blankPart(), amount, dueWay: 'week', week });
const DUE_DATE = '2026-12-20';
const limits = { leftCents: 15_000, today: '2026-11-10', dueDate: DUE_DATE };

describe('equalParts', () => {
	it('puts every odd cent in the last part, and adds up to the whole', () => {
		expect(equalParts(10_000, 3)).toEqual([3333, 3333, 3334]);
		expect(equalParts(15_000, 2)).toEqual([7500, 7500]);
		expect(equalParts(107, 12)).toEqual([8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 19]);
		for (let count = 2; count <= 12; count += 1) {
			expect(equalParts(123_457, count).reduce((sum, cents) => sum + cents, 0)).toBe(123_457);
		}
	});
});

const messages = (parts: SchedulePart[]) => scheduleErrors(parts, limits).map((error) => error.message);

describe('scheduleErrors', () => {
	it('takes parts that add up to all or less than what is left', () => {
		expect(messages([dated('75'), dated('75')])).toEqual([]);
		expect(messages([dated('10'), byWeek('20', '37')])).toEqual([]);
	});

	it('refuses parts that add up to a cent more', () => {
		expect(scheduleErrors([dated('75'), dated('75.01')], limits)).toEqual([
			{ message: 'These Invoices add up to $150.01. The most you can bill is $150.00', targetId: 'invoice-1-amount' }
		]);
	});

	it('names the Invoice and the field of each problem', () => {
		expect(scheduleErrors([dated('0'), dated('151', ''), dated('1', '2026-11-09'), byWeek('1', '50'), byWeek('0.001', '30')], limits)).toEqual([
			{ message: 'Invoice 1: Enter an amount to bill greater than $0.00', targetId: 'invoice-1-amount' },
			{ message: 'Invoice 2: Amount to bill must be $150.00 or less', targetId: 'invoice-2-amount' },
			{ message: 'Invoice 2: Enter the day this Invoice is due', targetId: 'invoice-2-due-on' },
			{ message: 'Invoice 3: The due day cannot be before today', targetId: 'invoice-3-due-on' },
			{ message: 'Invoice 4: Enter a week of pregnancy from 20 to 42', targetId: 'invoice-4-week' },
			{ message: 'Invoice 5: Enter an amount to bill greater than $0.00', targetId: 'invoice-5-amount' },
			{ message: 'Invoice 5: Week 30 is before today. Enter a later week or choose a date', targetId: 'invoice-5-week' }
		]);
	});
});

describe('scheduledInvoices', () => {
	it('reads each due day as it will fall, and says it', () => {
		const invoices = scheduledInvoices([dated('75.10'), byWeek('20', '37')], DUE_DATE);

		expect(invoices).toEqual([
			{ amountCents: 7510, due: { dueOn: '2099-01-05' }, dueDay: '2099-01-05' },
			{ amountCents: 2000, due: { gestationalWeek: 37 }, dueDay: '2026-11-29' }
		]);
		expect(invoices.map((invoice) => scheduledInvoiceText(invoice))).toEqual(['$75.10, due Jan 5, 2099', '$20.00, due Nov 29, 2026, week 37']);
	});

	it('counts weeks only on a birth Engagement with a due date', () => {
		expect(scheduleDueDate({ kind: 'birth', dueDate: DUE_DATE })).toBe(DUE_DATE);
		expect(scheduleDueDate({ kind: 'postpartum', dueDate: DUE_DATE })).toBeUndefined();
	});
});

describe('whatTheClientGets', () => {
	const client = { clientHasEmail: true, clientEmailSuppressed: false, clientPortalInviteStatus: 'accepted' } as EngagementSummary;
	const email = (changes: Partial<EngagementSummary>) => whatTheClientGets({ ...client, ...changes }, 3)[0]?.value;

	it('says one email for the whole schedule, only where one is sent', () => {
		expect(email({})).toBe('1 email now, for all 3 Invoices');
		expect(email({ clientHasEmail: false })).toBe('None. No email address on file');
		expect(email({ clientEmailSuppressed: true })).toBe('None. The email address is blocked');
		expect(email({ clientPortalInviteStatus: undefined })).toBe('None. Client sign-in: not invited');
	});
});

describe('the held schedule', () => {
	it('is given back only for its own Engagement', () => {
		const draft = { engagementId: 'eng-1', parts: [blankPart()], leftCents: 100 };
		holdSchedule(draft);

		expect(heldSchedule('eng-1')).toEqual(draft);
		expect(heldSchedule('eng-2')).toBeUndefined();
	});
});

describe('createPaymentSchedule', () => {
	it('sends every part in one request', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ invoices: [{ id: 'inv-1' }] }, 201));

		const created = await createPaymentSchedule(fetcher, 'practice-1', 'eng-1', scheduledInvoices([dated('75'), byWeek('20', '37')], DUE_DATE), 'by_hand');

		expect(created).toEqual([{ id: 'inv-1' }]);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/contract/payment-schedule', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ billingMode: 'by_hand', parts: [{ amountCents: 7500, dueOn: '2099-01-05' }, { amountCents: 2000, gestationalWeek: 37 }] })
		});
	});

	it('throws the refusal with its fields', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ message: 'No.', details: { parts: 'No.' } }, 400));

		await expect(createPaymentSchedule(fetcher, 'practice-1', 'eng-1', [])).rejects.toMatchObject({ details: { parts: 'No.' } });
	});
});

describe('scheduleRefusals', () => {
	it('names the Invoice of a part, and says the rest whole', () => {
		const refusal = new RefusalError('Too much.', { 'parts[2].amountCents': 'Amount must be more than $0.00', 'parts[0].gestationalWeek': 'Too early', parts: 'x' });

		expect(scheduleRefusals(refusal, '/parts')).toEqual([
			{ message: 'Invoice 3: Amount must be more than $0.00', href: '/parts#invoice-3-amount' },
			{ message: 'Invoice 1: Too early', href: '/parts#invoice-1-week' },
			{ message: 'Too much.', href: '/parts' }
		]);
	});

	it('says a lost connection in the words for one, and passes on anything else', () => {
		expect(scheduleRefusals(new TypeError('Failed to fetch'), '/parts')).toEqual([{ message: CONNECTION_PROBLEM }]);
		expect(scheduleRefusals(new RefusalError('Not signed.'), '/parts')).toEqual([{ message: 'Not signed.' }]);
		expect(scheduleRefusals([{ message: 'As built.' }], '/parts')).toEqual([{ message: 'As built.' }]);
	});
});
