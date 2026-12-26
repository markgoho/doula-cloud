import type { InvoicereminderTiming } from './bff.generated.js';
import { formatCalendarDayNear } from './dates.js';
import { addDays, isCalendarDay } from './dayRange.js';
import { CONNECTION_PROBLEM, RefusalError, type FormError } from './formErrors.js';
import { HoursFill } from './hoursFill.svelte.js';
import {
	billingModeOptions,
	cardPaymentsRefusal,
	MAX_INVOICE_WEEK,
	MIN_INVOICE_WEEK,
	shortAmount,
	weekOfPregnancyDay,
	type BillingMode,
	type InvoiceDueChoice
} from './invoice.js';
import { coveredWords, HOURS_CHANGED, type HoursDays, type InvoiceHours, type InvoiceHoursChoice } from './invoiceHours.js';
import { dollarsToCents } from './money.js';
import { dayIn } from './zonedTime.js';

export type ReminderTiming = InvoicereminderTiming;

/**
One Invoice about to be sent. A reader who is told no money names no amount, and the Invoice bills what is left.
*/
export interface PlannedInvoice {
	amountCents?: number;
	due: InvoiceDueChoice;
}

export interface InvoicePlan {
	billingMode?: BillingMode;
	invoices: PlannedInvoice[];
	hours?: InvoiceHoursChoice;
	/**
	Absent where the question was not asked, which leaves the Practice's last choice alone.
	*/
	reminders?: ReminderTiming[];
}

export interface InvoicePlanFacts {
	who: string;
	timeZone: string;
	/**
	The Practice's payment terms, one of the due days offered.
	*/
	termsDays: number;
	/**
	The Engagement's due date, where an Invoice can be due at a week of pregnancy.
	*/
	birthDue?: string;
	/**
	What is left to bill; undefined for a reader who is told no money.
	*/
	leftCents?: number;
	/**
	Undefined until the Practice has chosen how it bills.
	*/
	billingMode?: BillingMode;
	clientsCanPay: boolean;
	isOwner: boolean;
	isOwnerOrAdmin: boolean;
	paymentsSettingsHref: string;
	lastReminders: readonly ReminderTiming[];
	/**
	Whether an email reaches the Client, without which no reminder would.
	*/
	isEmailed: boolean;
	/**
	Given for an Invoice filled in from the hours worked.
	*/
	loadHours?: (days: HoursDays) => Promise<InvoiceHours>;
}

export type HowToPay = 'all' | '2' | '3' | 'part';
export type QuestionKind = 'mode' | 'hours' | 'how' | 'part' | 'due' | 'day' | 'remind';

export interface Question {
	key: string;
	kind: QuestionKind;
	/**
	Which payment it is about, from 0.
	*/
	index: number;
}

interface Due {
	choice: string | undefined;
	typed: string;
}

interface Answered {
	key: string;
	label: string;
	value: string;
	/**
	What its Change changes, for a screen reader.
	*/
	changes: string;
}

interface DueOption {
	value: string;
	label: string;
	day: string;
	week?: number;
}

/**
What the person has answered, as it is kept through a reload of the tab.
*/
export interface InvoiceAnswers {
	mode?: BillingMode;
	how?: HowToPay;
	part: string;
	dues: Due[];
	reminders: ReminderTiming[];
	isRemindersAnswered: boolean;
	current: string;
}

export const CHECK = 'check';
export const ANOTHER_DAY = 'other';
export const NOT_NOW = 'not-now';

const REMINDER_DAYS = 3;
const SOONEST_DAYS = 7;
const USUAL_TERMS_DAYS = 30;
// The weeks a birth doula asks for the balance by.
const BALANCE_WEEKS = [36, 37] as const;
const FULL_TERM_DAYS = 280;
const DAY_MS = 86_400_000;

const counts: Record<HowToPay, number> = { all: 1, 2: 2, 3: 3, part: 1 };
const ordinals = ['first', 'second', 'third'] as const;
const reminderMoves = [
	{ value: 'before', label: `${REMINDER_DAYS} days before`, move: -REMINDER_DAYS },
	{ value: 'after', label: `${REMINDER_DAYS} days after, if unpaid`, move: REMINDER_DAYS }
] as const;

const row = (key: string, label: string, value: string, changes = label.toLowerCase()): Answered => ({ key, label, value, changes });

const noDue = (): Due => ({ choice: undefined, typed: '' });

/**
The week of pregnancy a day falls in, week 40 starting on the due date.
*/
export function weekOfPregnancy(birthDue: string, day: string): number {
	return Math.floor((FULL_TERM_DAYS - (Date.parse(birthDue) - Date.parse(day)) / DAY_MS) / 7);
}

/**
`totalCents` in `count` payments of whole dollars, the last one taking what does not divide.
*/
export function splitEvenly(totalCents: number, count: number): number[] {
	const each = Math.floor(totalCents / count / 100) * 100;
	return Array.from({ length: count }, (_, index) => (index === count - 1 ? totalCents - each * (count - 1) : each));
}

/**
 * Sending an Invoice, one question at a time (#3299): what has been answered,
 * which question is next, and what will be sent. A question is asked only when
 * the answers so far leave it open, and Change goes to any of them again.
 */
export class InvoicePlanning {
	readonly #facts: () => InvoicePlanFacts;
	readonly #name: string;
	readonly #today: string;
	#isHoursSeen = $state(false);
	readonly #leftCents = $derived.by(() => this.#facts().leftCents);
	mode = $state<BillingMode>();
	how = $state<HowToPay>();
	part = $state('');
	dues = $state<Due[]>([noDue()]);
	reminders = $state<ReminderTiming[]>([]);
	isRemindersAnswered = $state(false);
	current = $state('');
	errors = $state.raw<FormError[]>([]);
	isChoosingDays = $state(false);
	readonly fill: HoursFill | undefined;

	/**
	What a first part leaves to bill, where the reader may send several Invoices at once.
	*/
	readonly restCents = $derived.by(() => {
		if (this.how !== 'part' || !this.#canSendSeveral) return 0;
		const part = dollarsToCents(this.part);
		return part === undefined ? 0 : Math.max(0, this.#leftCents! - part);
	});

	/**
	How many Invoices are sent.
	*/
	readonly count = $derived.by(() => {
		if (this.how === undefined) return 1;
		return this.restCents > 0 && this.dues[1]!.choice !== NOT_NOW ? 2 : counts[this.how];
	});

	/**
	What is being asked for: what the hours come to, or what is left to bill.
	*/
	readonly totalCents = $derived.by(() => (this.#leftCents === undefined ? undefined : (this.fill?.hours?.amountCents ?? this.#leftCents)));

	/**
	Each payment's amount, unknown to a reader who is told no money.
	*/
	readonly amounts = $derived.by((): (number | undefined)[] => {
		if (this.totalCents === undefined) return [undefined];
		if (this.how === 'part') return [dollarsToCents(this.part), ...(this.restCents > 0 ? [this.restCents] : [])];
		return splitEvenly(this.totalCents, this.count);
	});

	/**
	What is left to bill once these are sent.
	*/
	readonly leftAfterCents = $derived.by(() => {
		if (this.#leftCents === undefined) return 0;
		let sent = 0;
		for (const cents of this.amounts.slice(0, this.count)) sent += cents ?? 0;
		return this.#leftCents - sent;
	});

	readonly questions = $derived.by((): Question[] => {
		const { billingMode } = this.#facts();
		return [
			...(billingMode === undefined ? [{ key: 'mode', kind: 'mode' as const, index: 0 }] : []),
			...(this.fill ? [{ key: 'hours', kind: 'hours' as const, index: 0 }] : []),
			...(this.#leftCents === undefined ? [] : [{ key: 'how', kind: 'how' as const, index: 0 }]),
			...(this.how === 'part' ? [{ key: 'part', kind: 'part' as const, index: 0 }] : []),
			...this.#asked.flatMap((due, index) => [
				{ key: `due-${index}`, kind: 'due' as const, index },
				...(due.choice === ANOTHER_DAY ? [{ key: `day-${index}`, kind: 'day' as const, index }] : [])
			]),
			...(this.reminderOptions.length > 0 ? [{ key: 'remind', kind: 'remind' as const, index: 0 }] : [])
		];
	});

	readonly question = $derived(this.questions.find(({ key }) => key === this.current));

	/**
	The two reminders with the days they would go, less one whose every day has come.
	*/
	readonly reminderOptions = $derived.by(() => {
		if (!this.#facts().isEmailed) return [];
		const dues = this.#asked.map((_, index) => this.dueDay(index)).filter((day) => day !== undefined);
		return reminderMoves
			.map(({ value, label, move }) => ({ value, label, days: dues.map((day) => addDays(day, move)).filter((day) => day > this.#today) }))
			.filter(({ days }) => dues.length === 0 || days.length > 0)
			.map(({ value, label, days }) => ({ value, label, description: days.map((day) => this.say(day)).join(', ') }));
	});

	readonly chosenReminders = $derived(this.reminderOptions.filter(({ value }) => this.reminders.includes(value)));

	constructor(name: string, facts: () => InvoicePlanFacts) {
		this.#name = name;
		this.#facts = facts;
		const { timeZone, lastReminders, loadHours } = facts();
		// Read once, as the form opens; nothing on screen follows it.
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		this.#today = dayIn(new Date(), timeZone);
		this.reminders = [...lastReminders];
		this.fill = loadHours && new HoursFill(loadHours);
		void this.fill?.read();
		this.current = this.questions[0]!.key;
	}

	get #canSendSeveral(): boolean {
		return this.#facts().isOwnerOrAdmin && !this.fill;
	}

	// The rest is asked about only once there is some.
	get #asked(): Due[] {
		return this.how === 'part' && this.restCents === 0 ? this.dues.slice(0, 1) : this.dues;
	}

	get #remindersWords(): string {
		if (this.chosenReminders.length === 0) return 'None';
		if (this.count > 1) return this.chosenReminders.map(({ label }) => label).join('; ');
		return this.chosenReminders.map(({ value, description }) => (value === 'after' ? `${description} if unpaid` : description)).join(', ');
	}

	#which(index: number): string {
		if (this.restCents > 0) return `the ${index === 0 ? '' : 'other '}${shortAmount(this.amounts[index]!)}`;
		return this.count === 1 ? 'it' : `the ${ordinals[index]} payment`;
	}

	// What stops this question being answered as it stands.
	#problem({ kind, index }: Question): string | undefined {
		const { who, clientsCanPay } = this.#facts();
		if (kind === 'mode') {
			if (this.mode === undefined) return 'Select how this Practice bills Clients';
			return !clientsCanPay && this.mode === 'stripe' ? cardPaymentsRefusal(this.#facts()) : undefined;
		}
		if (kind === 'how') return this.how === undefined ? `Select how ${who} should pay` : undefined;
		if (kind === 'part') {
			const [cents] = this.amounts;
			if (cents === undefined) return 'Enter an amount, like 300';
			return cents > this.#leftCents! ? `Enter ${shortAmount(this.#leftCents!)} or less` : undefined;
		}
		if (kind === 'due') return [ANOTHER_DAY, NOT_NOW].includes(this.dues[index]!.choice ?? '') || this.dueDay(index) !== undefined ? undefined : `Select when ${this.#which(index)} is due`;
		if (kind === 'day') {
			const day = this.dueDay(index);
			if (day === undefined) return 'Enter a date';
			if (day >= this.earliestDay(index)) return undefined;
			return index === 0 ? 'Enter today or a later date' : `Enter a date after ${this.say(this.dueDay(index - 1)!)}`;
		}
		return undefined;
	}

	#isAnswered(question: Question): boolean {
		if (question.kind === 'hours') return this.#isHoursSeen;
		if (question.kind === 'remind') return this.isRemindersAnswered;
		return this.#problem(question) === undefined;
	}

	#targetId(question: Question): string {
		const id = this.fieldId(question);
		if (question.kind === 'mode') return `${id}-stripe`;
		if (question.kind === 'how') return `${id}-all`;
		return question.kind === 'due' ? `${id}-${this.dueOptions(question.index)[0]!.value}` : id;
	}

	#refuse(question: Question, message: string): void {
		const { isOwnerOrAdmin, paymentsSettingsHref } = this.#facts();
		const isStripeNeeded = question.kind === 'mode' && this.mode === 'stripe' && isOwnerOrAdmin;
		this.errors = [{ message, ...(isStripeNeeded ? { href: paymentsSettingsHref } : { targetId: this.#targetId(question) }) }];
	}

	// A later payment is never due before an earlier one.
	#clearDuesAfter(index: number): void {
		for (let later = index + 1; later < this.dues.length; later += 1) this.dues[later] = noDue();
	}

	// Whether a question comes before the one on screen, so its answer is listed.
	#isPast(key: string): boolean {
		if (this.current === CHECK) return true;
		const place = this.questions.findIndex((question) => question.key === key);
		return place !== -1 && place < this.questions.findIndex((question) => question.key === this.current);
	}

	#dueChoice(index: number): InvoiceDueChoice {
		const week = this.dueOptions(index).find(({ value }) => value === this.dues[index]!.choice)?.week;
		return week === undefined ? { dueOn: this.dueDay(index)! } : { gestationalWeek: week };
	}

	#questionAbout(field: string): Question | undefined {
		const [, part, name] = /^(?:parts\[(\d+)\]\.)?(\w+)$/.exec(field) ?? [];
		const kinds: Record<string, string> = {
			billingMode: 'mode',
			amountCents: this.how === 'part' ? 'part' : 'how',
			dueOn: `due-${part ?? 0}`,
			gestationalWeek: `due-${part ?? 0}`
		};
		return this.questions.find(({ key }) => name !== undefined && key === kinds[name]);
	}

	get howOptions(): { value: HowToPay; label: string; description?: string }[] {
		const total = this.totalCents!;
		const splits = this.#canSendSeveral ? ([2, 3] as const).filter((count) => total >= count * 100) : [];
		return [
			{ value: 'all', label: 'All at once' },
			...splits.map((count) => {
				const [each, ...rest] = splitEvenly(total, count);
				const isEven = rest.every((cents) => cents === each);
				return { value: `${count}` as const, label: `${count} payments of ${isEven ? '' : 'about '}${shortAmount(isEven ? each! : Math.round(total / count / 100) * 100)}` };
			}),
			{ value: 'part', label: this.fill ? 'Another amount' : 'Part of it now', description: 'You choose how much' }
		];
	}

	get modeOptions(): ReturnType<typeof billingModeOptions> {
		return billingModeOptions(this.#facts());
	}

	/**
	The refusal of the question on screen, as its own field says it.
	*/
	get fieldError(): string | undefined {
		return this.question && this.question.kind !== 'hours' ? this.errors[0]?.message : undefined;
	}

	/**
	What has been answered so far, each with the question a Change goes back to.
	*/
	get answered(): Answered[] {
		const rows: Answered[] = [];
		if (this.mode !== undefined && this.#isPast('mode')) rows.push(row('mode', 'Clients pay', this.modeOptions.find(({ value }) => value === this.mode)!.label.replace(/\.$/, ''), 'how Clients pay'));
		if (this.fill?.hours && this.#isPast('hours')) rows.push(row('hours', 'Hours', coveredWords(this.fill.hours.visits)));
		if (this.how !== undefined && this.#isPast(this.how === 'part' ? 'part' : 'how')) {
			const label = this.howOptions.find(({ value }) => value === this.how)?.label;
			const first = this.amounts[0]!;
			const part = this.restCents > 0 ? `${shortAmount(first)} of ${shortAmount(this.totalCents!)}` : undefined;
			rows.push(row('how', 'Amount', part ?? (this.count === 1 ? shortAmount(first) : label!)));
		}
		for (const [index, due] of this.#asked.entries()) {
			const day = this.dueDay(index);
			if ((day === undefined && due.choice !== NOT_NOW) || !this.#isPast(due.choice === ANOTHER_DAY ? `day-${index}` : `due-${index}`)) continue;
			const value = day === undefined ? 'Not now' : [this.say(day), this.weekWords(day)].filter(Boolean).join(', ');
			if (this.restCents > 0) rows.push(row(`due-${index}`, `${shortAmount(this.amounts[index]!)} due`, value, `when ${this.#which(index)} is due`));
			else if (this.count === 1) rows.push(row(`due-${index}`, 'Due', value, 'the due day'));
			else rows.push(row(`due-${index}`, `Payment ${index + 1} due`, value, `when payment ${index + 1} is due`));
		}
		if (this.current === CHECK && this.reminderOptions.length > 0) rows.push(row('remind', 'Reminders', this.#remindersWords));
		return rows;
	}

	get plan(): InvoicePlan {
		return {
			billingMode: this.#facts().billingMode === undefined ? this.mode : undefined,
			invoices: this.dues.slice(0, this.count).map((_, index) => ({ amountCents: this.amounts[index], due: this.#dueChoice(index) })),
			hours: this.fill?.choice,
			reminders: this.reminderOptions.length > 0 ? this.chosenReminders.map(({ value }) => value) : undefined
		};
	}

	get answers(): InvoiceAnswers {
		return {
			mode: this.mode,
			how: this.how,
			part: this.part,
			dues: $state.snapshot(this.dues),
			reminders: $state.snapshot(this.reminders),
			isRemindersAnswered: this.isRemindersAnswered,
			current: this.current
		};
	}

	/**
	Up to four days a doula would say out loud, soonest first, before "Another day".
	*/
	dueOptions(index: number): DueOption[] {
		const { termsDays, birthDue } = this.#facts();
		const after = index === 0 ? undefined : this.dueDay(index - 1);
		const from = after ?? this.#today;
		const terms = termsDays === SOONEST_DAYS ? USUAL_TERMS_DAYS : termsDays;
		const soon: DueOption[] =
			index === 0
				? [SOONEST_DAYS, ...(birthDue ? [] : [2 * SOONEST_DAYS]), terms].map((days) => ({ value: `in-${days}`, label: `In ${days} ${days === 1 ? 'day' : 'days'}`, day: addDays(from, days) }))
				: [{ value: 'later', label: `${USUAL_TERMS_DAYS} days later`, day: addDays(from, USUAL_TERMS_DAYS) }];
		const weeks: DueOption[] = birthDue ? BALANCE_WEEKS.map((week) => ({ value: `week-${week}`, label: `Week ${week}`, day: weekOfPregnancyDay(birthDue, week), week })) : [];
		return [...soon, ...weeks]
			.filter(({ day }, place, all) => day > from && all.findIndex((other) => other.day === day) === place)
			.toSorted((one, other) => one.day.localeCompare(other.day));
	}

	/**
	Whether this payment may be left for another time: only what a first part leaves.
	*/
	canWait(index: number): boolean {
		return index === 1 && this.restCents > 0;
	}

	dueDay(index: number): string | undefined {
		const { choice, typed } = this.dues[index]!;
		if (choice === ANOTHER_DAY) return isCalendarDay(typed) ? typed : undefined;
		return this.dueOptions(index).find(({ value }) => value === choice)?.day;
	}

	/**
	The first day a payment may be due on.
	*/
	earliestDay(index: number): string {
		return index === 0 ? this.#today : addDays(this.dueDay(index - 1)!, 1);
	}

	say(day: string): string {
		return formatCalendarDayNear(day, this.#facts().timeZone);
	}

	weekWords(day: string | undefined): string | undefined {
		const { birthDue } = this.#facts();
		if (!birthDue || day === undefined || !isCalendarDay(day)) return undefined;
		const week = weekOfPregnancy(birthDue, day);
		return week >= MIN_INVOICE_WEEK && week <= MAX_INVOICE_WEEK ? `week ${week}` : undefined;
	}

	fieldId(question: Question): string {
		return `${this.#name}-${question.key}`;
	}

	title({ kind, index }: Question): string {
		const { who } = this.#facts();
		switch (kind) {
			case 'mode': {
				return 'How does this Practice bill Clients?';
			}
			case 'hours': {
				return 'Which hours?';
			}
			case 'how': {
				return `How should ${who} pay the ${shortAmount(this.totalCents!)}?`;
			}
			case 'part': {
				return 'How much now?';
			}
			case 'due': {
				return `When is ${this.#which(index)} due?`;
			}
			case 'day': {
				return 'Which day?';
			}
			case 'remind': {
				return `Email ${who} a reminder? (optional)`;
			}
		}
	}

	go(key: string): void {
		this.errors = [];
		this.current = key;
	}

	pickHow(how: HowToPay): void {
		const length = how === 'part' && this.#canSendSeveral ? 2 : counts[how];
		// The first day still stands between all of it and a first part.
		const isKept = counts[how] === 1 && (this.how === undefined || counts[this.how] === 1);
		this.dues = [isKept ? this.dues[0]! : noDue(), ...Array.from({ length: length - 1 }, () => noDue())];
		this.how = how;
	}

	pickDue(index: number, choice: string): void {
		this.dues[index]!.choice = choice;
		this.#clearDuesAfter(index);
	}

	typeDay(index: number, typed: string): void {
		this.dues[index]!.typed = typed;
		this.#clearDuesAfter(index);
	}

	/**
	Reads the hours of the days typed, and says whether they are the ones on screen now.
	*/
	async didShowHours(): Promise<boolean> {
		this.errors = [];
		await this.fill!.read();
		return !this.fill!.isStale;
	}

	toggleDays(): void {
		this.isChoosingDays = !this.isChoosingDays;
		if (!this.isChoosingDays) this.fill!.keepShown();
	}

	/**
	Takes the answer on screen and goes to the first question still open, or says why it can't.
	*/
	async next(): Promise<void> {
		const question = this.question!;
		if (question.kind === 'hours') {
			if (this.fill!.isStale) {
				const isShown = await this.didShowHours();
				if (isShown) this.errors = [{ message: 'The dates changed. Check the hours and continue.' }];
				return;
			}
			this.#isHoursSeen = true;
		}
		const problem = this.#problem(question);
		if (problem !== undefined) {
			this.#refuse(question, problem);
			return;
		}
		if (question.kind === 'remind') this.isRemindersAnswered = true;
		this.go(this.questions.find((other) => !this.#isAnswered(other))?.key ?? CHECK);
	}

	/**
	The button's words: how many Invoices, and for how much.
	*/
	sendLabel(verb: string): string {
		if (this.count > 1) return `${verb} ${this.count} Invoices, ${shortAmount(this.totalCents!)}`;
		const [cents] = this.amounts;
		return cents === undefined ? `${verb} Invoice` : `${verb} ${shortAmount(cents)} Invoice`;
	}

	/**
	Reads a refused send onto the question it is about, and onto the last step where it names none.
	*/
	async refused(cause: unknown): Promise<void> {
		if (cause instanceof RefusalError) {
			if (this.fill && cause.code === HOURS_CHANGED) {
				this.go('hours');
				this.#isHoursSeen = false;
				await this.fill.read();
				this.errors = [{ message: cause.message }];
				return;
			}
			const [key, detail] = Object.entries(cause.details ?? {})[0] ?? [];
			const question = key === undefined ? undefined : this.#questionAbout(key);
			if (question && detail !== undefined) {
				this.go(question.key);
				this.#refuse(question, detail);
				return;
			}
		}
		const message = cause instanceof TypeError ? CONNECTION_PROBLEM : (cause instanceof Error ? cause.message : "We couldn't send the Invoice. Try again.");
		this.errors = [{ message }];
	}

	restore({ mode, how, part, dues, reminders, isRemindersAnswered, current }: InvoiceAnswers): void {
		this.mode = mode;
		this.how = how;
		this.part = part;
		this.dues = dues;
		this.reminders = reminders;
		this.isRemindersAnswered = isRemindersAnswered;
		// The hours are read again, so they are looked at again.
		if (!this.fill && (current === CHECK || this.questions.some(({ key }) => key === current))) this.current = current;
	}
}
