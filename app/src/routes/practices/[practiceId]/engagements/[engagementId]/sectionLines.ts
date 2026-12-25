/*
 * The Engagement record's section list (#3022): each line's icon and its
 * state in a few words. Pure: every value is something the screen already
 * reads, handed in with its dates already worded, and nothing here reads a
 * clock or the network.
 *
 * A line is `loading` while the read behind it is in flight (it draws nothing),
 * `failed` when the read was refused or lost (the red mark, named "could not be
 * read": a state not read is never shown as a calm line), or ready. `warning`
 * is a state that needs someone to act, `error` one that is late or unread.
 */
import type { IconName } from '#lib/components/atoms/Icon/manifest.js';
import { hoursKindLabel, lengthWords, type HoursBalance } from '#lib/hours.js';
import { formatAmount } from '#lib/invoice.js';
import type { SectionHeading } from './sectionOrder.js';

export type LineState = { words: string; label?: string; tone?: 'warning' | 'error' } | { pending: true };

export type ReadStatus = 'loading' | 'failed' | 'ready';

export const FAILED_WORDS = 'Could not be read';

export const SECTION_ICONS: Record<SectionHeading, IconName> = {
	'On call': 'phone-call',
	'Birth outcome': 'bookmark-simple',
	'Birth Plan': 'clipboard-text',
	Visits: 'calendar-blank',
	Hours: 'clock',
	Messages: 'chat-circle',
	'Care Plan': 'notebook',
	Contract: 'signature',
	Payer: 'credit-card',
	Invoices: 'receipt',
	Superbills: 'file-text',
	Claims: 'file-text',
	Offers: 'handshake',
	'Doula fees': 'hand-coins',
	Activity: 'clock-counter-clockwise',
	'Kind of care': 'hand-heart'
};

const failed = (): LineState => ({ words: FAILED_WORDS, label: 'could not be read', tone: 'error' });
const pending = (): LineState => ({ pending: true });

function unready(read: ReadStatus): LineState | undefined {
	if (read === 'failed') return failed();
	if (read === 'loading') return pending();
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
	/**
	Intake or active work no Doula is on, and one can be put on (#3106): the
	line where a Doula is put on says so. Completed work and an erased
	Client's are not asked for one.
	*/
	isDoulaWanted: boolean;
	tonight?: { isNobody: boolean; holders: readonly string[] };
	/**
	"now" while a time a Doula cannot be reached with nobody covering it is open, else "tonight".
	*/
	nobodyWhen?: 'now' | 'tonight';
	startsOn?: string;
}

export function onCallLine(input: OnCallInput): LineState {
	if (input.isDoulaWanted && !input.hasDoula) {
		return { words: 'No Doula', label: 'no Doula for this care', tone: 'warning' };
	}
	if (input.isEnded) {
		if (input.isPostpartum) return { words: 'No on-call days' };
		return { words: input.endedOn ? `Ended ${input.endedOn}` : 'Ended' };
	}
	if (!input.tonight && input.isUnread) return failed();
	if (input.tonight?.isNobody) {
		return input.nobodyWhen === 'now'
			? { words: 'Nobody on call', label: 'nobody on call now', tone: 'warning' }
			: { words: 'Nobody on call tonight', label: 'nobody on call tonight', tone: 'warning' };
	}
	if (input.tonight) return { words: `${input.tonight.holders.join(' and ')} tonight` };
	if (!input.hasDoula) return { words: 'No Doula' };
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
	const waiting = unready(input.read);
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
	const waiting = unready(input.read);
	if (waiting) return waiting;
	if (input.next) return { words: `Visit ${input.next.day}`, label: `Visit ${input.next.day}, ${input.next.clock}` };
	if (input.last) return { words: `Last Visit ${input.last}` };
	return { words: input.hasVisits ? 'None scheduled' : 'None yet' };
}

export interface HoursInput {
	read: ReadStatus;
	balances: readonly HoursBalance[];
	/**
	Visits that were given and have no length recorded.
	*/
	missingCount: number;
	isEnded: boolean;
}

const kindOf = (balance: HoursBalance) => (balance.kind === 'any' ? '' : ` ${hoursKindLabel(balance.kind).toLowerCase()}`);

export function hoursLine(input: HoursInput): LineState {
	const waiting = unready(input.read);
	if (waiting) return waiting;
	if (input.balances.length === 0) return { words: 'None yet' };
	if (input.missingCount > 0) {
		return { words: `${input.missingCount} ${input.missingCount === 1 ? 'Visit' : 'Visits'} with no length`, tone: 'warning' };
	}
	const over = input.balances.filter((balance) => balance.overMinutes > 0);
	if (over.length > 0) {
		return { words: over.map((balance) => `${lengthWords(balance.overMinutes)} over${kindOf(balance)}`).join(', '), tone: 'warning' };
	}
	const left = input.balances.filter((balance) => balance.leftMinutes > 0);
	if (left.length === 0) return { words: 'All used' };
	const amounts = left.map((balance) => `${lengthWords(balance.leftMinutes)}${kindOf(balance)}`).join(', ');
	return { words: `${amounts} ${input.isEnded ? 'unused' : 'left'}` };
}

export interface MessagesInput {
	read: ReadStatus;
	hasMessages: boolean;
	count: number;
	unansweredSince?: string;
}

export function messagesLine(input: MessagesInput): LineState {
	if (input.read === 'loading' && !input.hasMessages) return { words: 'None yet' };
	const waiting = unready(input.read);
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
	const waiting = unready(input.read);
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

export interface PayerInput {
	read: ReadStatus;
	/**
	The Payer in force today, in words, whether an Eligibility check applies to it, and whether one has confirmed it.
	*/
	current?: { words: string; isChecked: boolean; isConfirmed: boolean };
}

export function payerLine(input: PayerInput): LineState {
	const waiting = unready(input.read);
	if (waiting) return waiting;
	if (!input.current) return { words: 'Private pay' };
	const { words, isChecked, isConfirmed } = input.current;
	if (!isChecked) return { words };
	if (isConfirmed) return { words: `${words}, confirmed` };
	return { words: `${words}, not confirmed`, tone: 'warning' };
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
	if (!input.isContractRead) return pending();
	if (!input.isContractSigned) return { words: 'After the Contract is signed' };
	if (input.read === 'loading' && !input.hasInvoices) return { words: 'Nothing owed' };
	const waiting = unready(input.read);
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

export interface SuperbillsInput {
	read: ReadStatus;
	issuedCount: number;
	draftCount: number;
	/**
	A Refund or a reversed Payment left less paid than the issued Superbills charge.
	*/
	isOutOfDate: boolean;
}

export function superbillsLine(input: SuperbillsInput): LineState {
	const waiting = unready(input.read);
	if (waiting) return waiting;
	if (input.isOutOfDate) return { words: 'Out of date', label: 'Superbills out of date', tone: 'warning' };
	return draftedWords(input.issuedCount, 'issued', input.draftCount);
}

function draftedWords(doneCount: number, doneWord: string, draftCount: number): LineState {
	const parts = [
		doneCount > 0 ? `${doneCount} ${doneWord}` : '',
		draftCount > 0 ? `${draftCount} ${draftCount === 1 ? 'draft' : 'drafts'}` : ''
	].filter(Boolean);
	return { words: parts.length > 0 ? parts.join(', ') : 'None yet' };
}

export interface ClaimsInput {
	read: ReadStatus;
	draftCount: number;
	sentCount: number;
}

export function claimsLine(input: ClaimsInput): LineState {
	const waiting = unready(input.read);
	if (waiting) return waiting;
	return draftedWords(input.sentCount, 'sent', input.draftCount);
}

export interface OffersInput {
	read: ReadStatus;
	openCount: number;
	latestSent?: string;
	availableCount?: number;
	/**
	The day the family decides by, already worded, while the work is the family's to give.
	*/
	familyDecidesBy?: string;
	hasFamilyDayPassed?: boolean;
	bookedOn?: string;
}

export function offersLine(input: OffersInput): LineState {
	const waiting = unready(input.read);
	if (waiting) return waiting;
	if (input.familyDecidesBy) {
		if (input.hasFamilyDayPassed) return { words: `Nobody booked by ${input.familyDecidesBy}` };
		const available = input.availableCount ?? 0;
		const counted = available > 0 ? `${available} available` : `${input.openCount} open`;
		return { words: `${counted}, family decides by ${input.familyDecidesBy}` };
	}
	if (input.openCount === 0) return { words: input.bookedOn ? `Booked ${input.bookedOn}` : 'None open' };
	return { words: `${input.openCount} open${input.latestSent ? `, sent ${input.latestSent}` : ''}` };
}

export interface DoulaFeesInput {
	read: ReadStatus;
	paid: number;
	total: number;
}

export function doulaFeesLine(input: DoulaFeesInput): LineState {
	const waiting = unready(input.read);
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
	const waiting = unready(input.read);
	if (waiting) return waiting;
	return { words: input.newest ?? 'Nothing yet' };
}

export function kindOfCareLine(kindWords: string): LineState {
	return { words: kindWords };
}
