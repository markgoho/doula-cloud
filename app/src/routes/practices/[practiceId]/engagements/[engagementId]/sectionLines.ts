/*
 * The Engagement record's section list (#3022): each line's icon and its
 * state in a few words. Pure: every value is something the screen already
 * reads, handed in with its dates already worded, and nothing here reads a
 * clock or the network.
 *
 * A line is `loading` while the read behind it is in flight (a placeholder bar
 * of sample words holds its place), `failed` when the read was refused or lost
 * ("Could not be read", with no tone: a state not read is never guessed), or
 * ready. `warning` is a state that needs someone to act, `error` one that is late.
 */
import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
import { formatAmount } from '#lib/invoice.js';
import type { SectionHeading } from './sectionOrder.js';

export type LineState = { words: string; label?: string; tone?: 'warning' | 'error' } | { pending: string };

export type ReadStatus = 'loading' | 'failed' | 'ready';

export const FAILED_WORDS = 'Could not be read';

export const SECTION_ICONS: Record<SectionHeading, IconName> = {
	'On call': 'phone-call',
	'Birth outcome': 'baby',
	'Birth Plan': 'clipboard-text',
	Visits: 'calendar-blank',
	Messages: 'chat-circle',
	'Care Plan': 'notebook',
	Contract: 'signature',
	Invoices: 'receipt',
	Offers: 'handshake',
	'Doula fees': 'hand-coins',
	Activity: 'clock-counter-clockwise',
	Details: 'identification-card'
};

/**
The sample words a placeholder bar holds while a line's read is in flight.
*/
export const PENDING_WORDS: Record<SectionHeading, string> = {
	'On call': 'Priya Raman tonight',
	'Birth outcome': 'Live birth, Nov 30',
	'Birth Plan': '4 of 6 answered',
	Visits: 'Next Fri Dec 11',
	Messages: 'Since Wednesday',
	'Care Plan': '2 of 3 answered',
	Contract: 'Sent Oct 5, not signed',
	Invoices: '$750.00 owed',
	Offers: '1 open, sent Nov 10',
	'Doula fees': '1 of 2 paid',
	Activity: '10 minutes ago',
	Details: '(585) 555-0142'
};

const failed = (): LineState => ({ words: FAILED_WORDS });
const pending = (heading: SectionHeading): LineState => ({ pending: PENDING_WORDS[heading] });

function unready(heading: SectionHeading, read: ReadStatus): LineState | undefined {
	if (read === 'failed') return failed();
	if (read === 'loading') return pending(heading);
	return undefined;
}

export interface OnCallInput {
	/**
	The on-call read was refused and the Engagement read has no word on tonight.
	*/
	isUnread: boolean;
	isEnded: boolean;
	isPostpartum: boolean;
	endedOn?: string;
	hasDoula: boolean;
	tonight?: { isNobody: boolean; holders: readonly string[] };
	startsOn?: string;
}

export function onCallLine(input: OnCallInput): LineState {
	if (input.isEnded) {
		if (input.isPostpartum) return { words: 'No on-call days' };
		return { words: input.endedOn ? `Ended ${input.endedOn}` : 'Ended' };
	}
	if (!input.tonight && input.isUnread) return failed();
	if (input.tonight?.isNobody) return { words: 'Nobody tonight', tone: 'warning' };
	if (input.tonight) return { words: `${input.tonight.holders.join(' and ')} tonight` };
	if (!input.hasDoula) return { words: 'No Doula yet' };
	return { words: input.startsOn ? `Starts ${input.startsOn}` : 'No on-call days' };
}

export function birthOutcomeLine(input: { outcomeLabel?: string; endedOn?: string }): LineState {
	if (!input.outcomeLabel) return { words: 'Not recorded' };
	return { words: input.endedOn ? `${input.outcomeLabel}, ${input.endedOn}` : input.outcomeLabel };
}

export interface PlanInput {
	read: ReadStatus;
	/**
	`planProgress`'s words for the Plan, when there is one.
	*/
	progress?: string;
	/**
	Why a Plan that was never started is not asked for.
	*/
	notNeeded?: 'postpartum' | 'outcome';
}

/**
"3 of 14 questions answered" is "3 of 14 answered" on a line, which has less room.
*/
export function planWords(progress: string): string {
	if (progress === 'This Plan asks no questions.') return 'No questions';
	return progress.replace(/ questions? answered$/, ' answered');
}

export function planLine(heading: 'Birth Plan' | 'Care Plan', input: PlanInput): LineState {
	const waiting = unready(heading, input.read);
	if (waiting) return waiting;
	if (input.progress === undefined) {
		if (input.notNeeded === 'postpartum') return { words: 'Not for postpartum care' };
		if (input.notNeeded === 'outcome') return { words: 'Not needed now' };
		return { words: 'Not started' };
	}
	return { words: planWords(input.progress) };
}

export interface VisitsInput {
	read: ReadStatus;
	/**
	The Engagement read says there is a Visit, so a read in flight has something to say.
	*/
	hasVisits: boolean;
	next?: { day: string; clock: string };
	last?: string;
}

export function visitsLine(input: VisitsInput): LineState {
	if (input.read === 'loading' && !input.hasVisits) return { words: 'None yet' };
	const waiting = unready('Visits', input.read);
	if (waiting) return waiting;
	if (input.next) return { words: `Next ${input.next.day}`, label: `Next ${input.next.day}, ${input.next.clock}` };
	if (input.last) return { words: `Last ${input.last}` };
	return { words: input.hasVisits ? 'None scheduled' : 'None yet' };
}

export interface MessagesInput {
	read: ReadStatus;
	hasMessages: boolean;
	count: number;
	unansweredSince?: string;
}

export function messagesLine(input: MessagesInput): LineState {
	if (input.read === 'loading' && !input.hasMessages) return { words: 'None yet' };
	const waiting = unready('Messages', input.read);
	if (waiting) return waiting;
	if (input.count === 0) return { words: 'None yet' };
	if (input.unansweredSince) {
		return { words: `Since ${input.unansweredSince}`, label: `Unanswered since ${input.unansweredSince}`, tone: 'warning' };
	}
	return { words: 'Answered' };
}

export interface ContractInput {
	read: ReadStatus;
	hasContract: boolean;
	status?: string;
	signedOn?: string;
	sentOn?: string;
	hasOpenVoidRequest: boolean;
}

export function contractLine(input: ContractInput): LineState {
	if (input.read === 'loading' && !input.hasContract) return { words: 'None yet' };
	const waiting = unready('Contract', input.read);
	if (waiting) return waiting;
	if (!input.status) return { words: 'None yet' };
	if (input.hasOpenVoidRequest && input.status === 'signed') return { words: 'Void requested', tone: 'warning' };
	switch (input.status) {
		case 'signed': {
			return { words: input.signedOn ? `Signed ${input.signedOn}` : 'Signed' };
		}
		case 'sent': {
			return { words: input.sentOn ? `Sent ${input.sentOn}, not signed` : 'Sent, not signed' };
		}
		case 'draft': {
			return { words: 'Draft, not sent', tone: 'warning' };
		}
		case 'voided': {
			return { words: 'Voided' };
		}
		default: {
			return { words: input.status };
		}
	}
}

export interface InvoicesInput {
	read: ReadStatus;
	hasInvoices: boolean;
	/**
	There is no Invoice to ask about until the Contract is signed.
	*/
	isContractSigned: boolean;
	isContractRead: boolean;
	/**
	A money reader's sums; a contractor reads `open` and has no amount.
	*/
	owed?: { overdueCents: number; owedCents: number; oldestOverdueOn?: string; nextDueOn?: string };
	open?: { openCount: number; overdueCount: number; nextDueOn?: string };
	formatDay: (day: string) => string;
}

export function invoicesLine(input: InvoicesInput): LineState {
	if (!input.isContractRead) return pending('Invoices');
	if (!input.isContractSigned) return { words: 'After the Contract is signed' };
	if (input.read === 'loading' && !input.hasInvoices) return { words: 'Nothing owed' };
	const waiting = unready('Invoices', input.read);
	if (waiting) return waiting;
	const { owed, open } = input;
	if (owed) {
		if (owed.overdueCents > 0) {
			const since = owed.oldestOverdueOn ? ` since ${input.formatDay(owed.oldestOverdueOn)}` : '';
			const overdue = `${formatAmount(owed.overdueCents)} overdue`;
			return { words: overdue, label: `${overdue}${since}`, tone: 'error' };
		}
		if (owed.owedCents > 0) {
			const due = owed.nextDueOn ? `, due ${input.formatDay(owed.nextDueOn)}` : '';
			const amount = `${formatAmount(owed.owedCents)} owed`;
			return { words: amount, label: `${amount}${due}` };
		}
		return { words: 'Nothing owed' };
	}
	if (!open || open.openCount === 0) return { words: 'Nothing owed' };
	const due = open.nextDueOn ? `, due ${input.formatDay(open.nextDueOn)}` : '';
	if (open.overdueCount > 0) {
		const counts = `${open.openCount} open, ${open.overdueCount} overdue`;
		return { words: counts, label: `${counts}${due}`, tone: 'error' };
	}
	return { words: `${open.openCount} open`, label: `${open.openCount} open${due}` };
}

export interface OffersInput {
	read: ReadStatus;
	openCount: number;
	latestSent?: string;
}

export function offersLine(input: OffersInput): LineState {
	const waiting = unready('Offers', input.read);
	if (waiting) return waiting;
	if (input.openCount === 0) return { words: 'None open' };
	return { words: `${input.openCount} open${input.latestSent ? `, sent ${input.latestSent}` : ''}` };
}

export interface DoulaFeesInput {
	read: ReadStatus;
	paid: number;
	total: number;
}

export function doulaFeesLine(input: DoulaFeesInput): LineState {
	const waiting = unready('Doula fees', input.read);
	if (waiting) return waiting;
	if (input.paid === 0) return { words: 'Nothing paid yet' };
	if (input.paid === input.total) return { words: 'All paid' };
	return { words: `${input.paid} of ${input.total} paid` };
}

export interface ActivityInput {
	read: ReadStatus;
	newest?: string;
}

export function activityLine(input: ActivityInput): LineState {
	const waiting = unready('Activity', input.read);
	if (waiting) return waiting;
	return { words: input.newest ?? 'Nothing yet' };
}

export interface DetailsInput {
	read: ReadStatus;
	isErased: boolean;
	/**
	The Client's number, as it is read aloud.
	*/
	phone?: string;
}

export function detailsLine(input: DetailsInput): LineState {
	const waiting = unready('Details', input.read);
	if (waiting) return waiting;
	if (input.isErased) return { words: 'Client erased' };
	return { words: input.phone ?? 'No phone given' };
}
