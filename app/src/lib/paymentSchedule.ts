/**
 * A payment schedule (#3939): several Invoices on one Contract, each with an
 * amount and a due day, set up in one request. What is typed is held in this
 * module while the check page is read, so Back finds it.
 */
import { readRoute, routeRequest } from './bffRoute.js';
import type { PaymentsInvoiceView } from './bff.generated.js';
import { formatCalendarDay } from './dates.js';
import type { EngagementSummary } from './engagementDetail.js';
import type { Fetcher } from './fetcher.js';
import { CONNECTION_PROBLEM, errorsFromCause, isFormErrors, refusalError, RefusalError, type FormError } from './formErrors.js';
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
import { clientSignInText, hasAcceptedPortalInvite } from './portalInvite.js';
import { dollarsToCents } from './rates.js';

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

const held: { draft?: ScheduleDraft } = {};

export function holdSchedule(draft: ScheduleDraft): void {
	held.draft = draft;
}

export function heldSchedule(engagementId: string): ScheduleDraft | undefined {
	return held.draft?.engagementId === engagementId ? held.draft : undefined;
}

export function dropSchedule(): void {
	held.draft = undefined;
}

/**
`totalCents` in `count` equal parts, the cents that do not divide in the last.
*/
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

/**
What is wrong with the parts, each entry naming its Invoice; empty when they can be reviewed.
*/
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

/**
The Engagement's due date, where a week of pregnancy can name a due day.
*/
export function scheduleDueDate(engagement: Pick<EngagementSummary, 'kind' | 'dueDate'>): string | undefined {
	return canBillByWeek(engagement.kind, engagement.dueDate) ? engagement.dueDate : undefined;
}

/**
The Invoices that parts with no `scheduleErrors` ask for.
*/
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
	if (!engagement.clientHasEmail) return 'None. No email address on file';
	const signIn = { portalInviteStatus: engagement.clientPortalInviteStatus, portalInviteDelivery: engagement.clientPortalInviteDelivery, emailSuppressed: engagement.clientEmailSuppressed };
	if (!hasAcceptedPortalInvite(signIn)) return `None. Client sign-in: ${clientSignInText(signIn)}`;
	if (engagement.clientEmailSuppressed) return 'None. The email address is blocked';
	return `${count} emails now, one for each Invoice`;
}

/**
What the Client is sent and when, as `invoicenotice` sends it: one email for
each Invoice as it is created, and nothing on the day it falls due.
*/
export function whatTheClientGets(engagement: EngagementSummary, count: number): { label: string; value: string }[] {
	return [
		{ label: 'Email', value: emailText(engagement, count) },
		{ label: 'Reminders', value: 'None' },
		{ label: 'After signing in', value: `All ${count} Invoices from now, each with its due day` }
	];
}

/**
Creates every Invoice of the schedule, or none.
*/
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

/**
The check page's refusals: one about a part names its Invoice and links back to where it is typed.
*/
export function scheduleRefusals(cause: unknown, partsHref: string): FormError[] {
	if (isFormErrors(cause)) return cause;
	if (cause instanceof TypeError) return [{ message: CONNECTION_PROBLEM }];
	if (!(cause instanceof RefusalError) || !cause.details) return errorsFromCause(cause);
	return Object.entries(cause.details).map(([key, detail]) => {
		const part = /^parts\[(\d+)\]\.(\w+)$/.exec(key);
		if (!part) return { message: cause.message, href: partsHref };
		const index = Number(part[1]);
		return { message: about(index, detail), href: `${partsHref}#${partFieldId(index, REFUSED_FIELDS[part[2]!] ?? 'amount')}` };
	});
}
