import { readRoute, routeRequest } from './bffRoute.js';
import type { PaymentsInvoiceView } from './bff.generated.js';
import { noClientEmailReason } from './clientEmail.js';
import { formatCalendarDay } from './dates.js';
import type { EngagementSummary } from './engagementDetail.js';
import type { Fetcher } from './fetcher.js';
import { refusalError, namedRefusals, type FormError } from './formErrors.js';
import {
	canBillByWeek,
	formatAmount,
	invoiceAmountError,
	invoiceDueDateError,
	invoiceDueWeekError,
	weekOfPregnancyDay,
	type BillingMode,
	type InvoiceDueChoice
} from './invoice.js';
import { dollarsToCents } from './rates.js';
import { forgetTyped, keepTyped, typed } from './typedForms.js';

const CREATE = 'POST /api/practices/{practiceId}/engagements/{engagementId}/contract/payment-schedule' as const;

export const MIN_SCHEDULE_PARTS = 2;
export const MAX_SCHEDULE_PARTS = 12;

export interface SchedulePart {
	amount: string;
	dueWay: 'date' | 'week';
	dueOn: string;
	week: string;
}

export interface ScheduleDraft {
	engagementId: string;
	parts: SchedulePart[];
	leftCents: number;
	billingMode?: BillingMode;
}

export interface ScheduledInvoice {
	amountCents: number;
	due: InvoiceDueChoice;
	dueDay: string;
}

export const blankPart = (): SchedulePart => ({ amount: '', dueWay: 'date', dueOn: '', week: '' });

const HELD = 'payment-schedule-draft';

export function holdSchedule(draft: ScheduleDraft): void {
	keepTyped(HELD, draft);
}

export function heldSchedule(engagementId: string): ScheduleDraft | undefined {
	const draft = typed<ScheduleDraft>(HELD);
	return draft?.engagementId === engagementId ? draft : undefined;
}

export function dropSchedule(): void {
	forgetTyped(HELD);
}

export function equalParts(totalCents: number, count: number): number[] {
	const each = Math.floor(totalCents / count);
	return Array.from({ length: count }, (_, index) => (index === count - 1 ? totalCents - each * (count - 1) : each));
}

export const partFieldId = (index: number, field: 'amount' | 'due-on' | 'week') => `invoice-${index + 1}-${field}`;

export const scheduleTotal = (parts: readonly SchedulePart[]): number =>
	parts.reduce((sum, part) => sum + (dollarsToCents(part.amount) ?? 0), 0);

const about = (index: number, message: string) => `Invoice ${index + 1}: ${message}`;

function partErrors(part: SchedulePart, index: number, leftCents: number, today: string, dueDate: string | undefined): FormError[] {
	const amount = invoiceAmountError(part.amount, leftCents);
	const isByWeek = dueDate !== undefined && part.dueWay === 'week';
	const due = isByWeek ? invoiceDueWeekError(part.week, dueDate, today) : invoiceDueDateError(part.dueOn, today);
	return [
		...(amount ? [{ message: about(index, amount), targetId: partFieldId(index, 'amount') }] : []),
		...(due ? [{ message: about(index, due), targetId: partFieldId(index, isByWeek ? 'week' : 'due-on') }] : [])
	];
}

export function scheduleErrors(
	parts: readonly SchedulePart[],
	{ leftCents, today, dueDate }: { leftCents: number; today: string; dueDate: string | undefined }
): FormError[] {
	const errors = parts.flatMap((part, index) => partErrors(part, index, leftCents, today, dueDate));
	if (errors.length > 0) return errors;
	const total = scheduleTotal(parts);
	if (total <= leftCents) return [];
	return [
		{
			message: `These Invoices add up to ${formatAmount(total)}. The most you can bill is ${formatAmount(leftCents)}`,
			targetId: partFieldId(0, 'amount')
		}
	];
}

export function scheduleDueDate(engagement: Pick<EngagementSummary, 'kind' | 'dueDate'>): string | undefined {
	return canBillByWeek(engagement.kind, engagement.dueDate) ? engagement.dueDate : undefined;
}

export function scheduledInvoices(parts: readonly SchedulePart[], dueDate: string | undefined): ScheduledInvoice[] {
	return parts.map((part) => {
		const amountCents = dollarsToCents(part.amount)!;
		if (dueDate !== undefined && part.dueWay === 'week') {
			const week = Number(part.week);
			return { amountCents, due: { gestationalWeek: week }, dueDay: weekOfPregnancyDay(dueDate, week) };
		}
		return { amountCents, due: { dueOn: part.dueOn }, dueDay: part.dueOn };
	});
}

export function scheduledInvoiceText({ amountCents, due, dueDay }: ScheduledInvoice): string {
	const week = 'gestationalWeek' in due ? `, week ${due.gestationalWeek}` : '';
	return `${formatAmount(amountCents)}, due ${formatCalendarDay(dueDay)}${week}`;
}

function emailText(engagement: EngagementSummary, count: number): string {
	return noClientEmailReason(engagement) ?? `1 email now, for all ${count} Invoices`;
}

/**
What the Client is sent and when, as `invoicenotice` sends it: one email for
the whole schedule as it is created, and nothing on the day it falls due.
*/
export function whatTheClientGets(engagement: EngagementSummary, count: number): { label: string; value: string }[] {
	return [
		{ label: 'Email', value: emailText(engagement, count) },
		{ label: 'Reminders', value: 'None' },
		{ label: 'After signing in', value: `All ${count} Invoices from now, each with its due day` }
	];
}

export async function createPaymentSchedule(
	fetcher: Fetcher,
	practiceId: string,
	engagementId: string,
	invoices: readonly ScheduledInvoice[],
	billingMode?: BillingMode
): Promise<PaymentsInvoiceView[]> {
	const parts = invoices.map(({ amountCents, due }) => ({ amountCents, ...due }));
	const body = JSON.stringify({ billingMode, parts });
	const response = await fetcher(...routeRequest(CREATE, { practiceId, engagementId }, { headers: { 'Content-Type': 'application/json' }, body }));
	if (!response.ok) throw await refusalError(response);
	const created = await readRoute(CREATE, response);
	return created.invoices;
}

const REFUSED_FIELDS: Record<string, 'due-on' | 'week'> = { dueOn: 'due-on', gestationalWeek: 'week' };

export function scheduleRefusals(cause: unknown, partsHref: string): FormError[] {
	return namedRefusals(cause, (key, detail, message) => {
		const part = /^parts\[(\d+)\]\.(\w+)$/.exec(key);
		if (!part) return { message, href: partsHref };
		const index = Number(part[1]);
		return { message: about(index, detail), href: `${partsHref}#${partFieldId(index, REFUSED_FIELDS[part[2]!] ?? 'amount')}` };
	});
}
