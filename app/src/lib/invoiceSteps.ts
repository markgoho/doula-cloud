import type { InvoicereminderReminder, InvoicereminderState, InvoicereminderTiming } from './bff.generated.js';
import type { IconName } from './components/atoms/Icon/manifest.js';
import { reminderDeliveryWords } from './contract.js';
import { formatCalendarDayNear } from './dates.js';
import { paymentMethodLabels, shortAmount, type ContractBilling, type Invoice } from './invoice.js';
import { dayIn } from './zonedTime.js';

/**
One thing that happens to an Invoice, on its day.
*/
export interface InvoiceStep {
	key: string;
	/**
	`YYYY-MM-DD`, in the Practice's zone.
	*/
	day: string;
	dayWords: string;
	label: string;
	icon: IconName;
	/**
	`done` has happened, `next` will, `late` was meant to and hasn't, `off` won't unless someone says so.
	*/
	state: 'done' | 'next' | 'late' | 'off' | 'paid';
	/**
	Set where a person turns this reminder on and off.
	*/
	timing?: InvoicereminderTiming;
	/**
	Whether pressing it sends a reminder now.
	*/
	isRemindNow?: boolean;
}

export interface InvoiceStepsFor {
	timeZone: string;
	/**
	Whether the reader may change the reminders.
	*/
	canAct: boolean;
	now?: Date;
}

const reminderLabels: Record<InvoicereminderState, string> = {
	on: 'Reminder',
	off: 'Email a reminder',
	stopped: 'Reminder stopped',
	not_sent: 'Reminder not sent',
	queued: 'Reminder on its way',
	sent: 'Reminder sent',
	not_delivered: 'Reminder not delivered'
};

const TO_COME: ReadonlySet<InvoicereminderState> = new Set(['on', 'off', 'stopped']);

function paidLabel({ activePaymentKind, activePaymentMethod }: Invoice): string {
	if (activePaymentKind === 'stripe') return 'Paid by card';
	if (activePaymentMethod === undefined || activePaymentMethod === 'other') return 'Paid';
	return `Paid by ${paymentMethodLabels[activePaymentMethod].toLowerCase()}`;
}

/**
The Invoice's own days, in the order they happen: sent, reminded, due and paid.
*/
export function invoiceSteps(invoice: Invoice, { timeZone, canAct, now = new Date() }: InvoiceStepsFor): InvoiceStep[] {
	const today = dayIn(now, timeZone);
	const say = (day: string) => formatCalendarDayNear(day, timeZone, now);
	const isOpen = invoice.status === 'open';
	const isActing = canAct && isOpen && !invoice.paymentProcessing;
	const step = (key: string, day: string, rest: Omit<InvoiceStep, 'key' | 'day' | 'dayWords'>): InvoiceStep => ({ key, day, dayWords: say(day), ...rest });

	function setReminder({ timing, on, state }: InvoicereminderReminder): InvoiceStep | undefined {
		if (!TO_COME.has(state)) return step(timing, on, { label: reminderLabels[state], icon: 'envelope-simple', state: state === 'not_sent' || state === 'not_delivered' ? 'off' : 'done' });
		if (!isOpen || (!isActing && state === 'off')) return undefined;
		const label = timing === 'after' && state !== 'stopped' ? `${reminderLabels[state]}, if unpaid` : reminderLabels[state];
		return step(timing, on, { label, icon: 'envelope-simple', state: state === 'on' ? 'next' : 'off', timing: isActing ? timing : undefined });
	}

	const { reminded, paidOn, dueOn } = invoice;
	const due = isOpen
		? step('due', dueOn, invoice.daysOverdue > 0 ? { label: 'Was due', icon: 'calendar-blank', state: 'late' } : { label: 'Due', icon: 'calendar-blank', state: 'next' })
		: (paidOn && dueOn <= paidOn ? step('due', dueOn, { label: 'Due', icon: 'calendar-blank', state: 'done' }) : undefined);
	const became = reminded && reminderDeliveryWords(reminded.delivery);

	return [
		step('sent', invoice.raisedOn, { label: invoice.sent?.by ? `Sent by ${invoice.sent.by}` : 'Sent', icon: 'paper-plane-tilt', state: 'done' }),
		...(invoice.reminders ?? []).map((reminder) => setReminder(reminder)),
		reminded &&
			step('reminded', dayIn(new Date(reminded.at), timeZone), {
				label: [`Reminded by ${reminded.by}`, became].filter(Boolean).join(', '),
				icon: 'envelope-simple',
				state: 'done'
			}),
		due,
		isActing && invoice.canRemind ? { ...step('now', today, { label: 'Remind now', icon: 'plus', state: 'off', isRemindNow: true }), dayWords: 'Today' } : undefined,
		paidOn ? step('paid', paidOn, { label: paidLabel(invoice), icon: 'check', state: 'paid' }) : undefined
	]
		.filter((one) => one !== undefined)
		.toSorted((one, other) => one.day.localeCompare(other.day));
}

/**
The reminders to ask for once `timing` is turned on or off, the other left as it is.
*/
export function remindersAfter(invoice: Pick<Invoice, 'reminders'>, timing: InvoicereminderTiming, isOn: boolean): InvoicereminderTiming[] {
	const on = (invoice.reminders ?? []).filter((reminder) => reminder.timing !== timing && reminder.state === 'on').map((reminder) => reminder.timing);
	return isOn ? [...on, timing] : on;
}

export type FeePartKind = 'paid' | 'refunded' | 'late' | 'owed' | 'written_off' | 'left';

export interface FeePart {
	kind: FeePartKind;
	label: string;
	cents: number;
	words: string;
}

const feeLabels: [FeePartKind, string][] = [
	['paid', 'Paid'],
	['refunded', 'Refunded'],
	['late', 'Overdue'],
	['owed', 'Owed'],
	['written_off', 'Written off'],
	['left', 'Left to bill']
];

function sharesOf({ status, amountCents, refundedCents, daysOverdue, paymentProcessing }: Invoice): [FeePartKind, number][] {
	switch (status) {
		case 'paid': {
			return [
				['paid', amountCents - refundedCents],
				['refunded', refundedCents]
			];
		}
		case 'uncollectible': {
			return [['written_off', amountCents]];
		}
		case 'open': {
			return [[!paymentProcessing && daysOverdue > 0 ? 'late' : 'owed', amountCents]];
		}
		default: {
			return [];
		}
	}
}

/**
Where the Contract's price stands: what is paid, late, owed and not sent yet, less the parts that are nothing.
*/
export function feeParts(invoices: readonly Invoice[], billing: ContractBilling): FeePart[] {
	const sums: Record<FeePartKind, number> = { paid: 0, refunded: 0, late: 0, owed: 0, written_off: 0, left: billing.unbilledCents };
	for (const invoice of invoices) {
		if (invoice.contractId !== billing.contractId) continue;
		for (const [kind, cents] of sharesOf(invoice)) sums[kind] += cents;
	}
	return feeLabels
		.map(([kind, label]) => ({ kind, label, cents: sums[kind], words: `${label} ${shortAmount(sums[kind])}` }))
		.filter(({ cents }) => cents > 0);
}
