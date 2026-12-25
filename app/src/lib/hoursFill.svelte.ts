import { formatCalendarDay } from './dates.js';
import { CONNECTION_PROBLEM, RefusalError } from './formErrors.js';
import type { HoursDays, InvoiceHours, InvoiceHoursChoice } from './invoiceHours.js';

/**
The hours an Invoice is about to bill: the days typed, and what those days hold once they are read.
*/
export class HoursFill {
	readonly #load: (days: HoursDays) => Promise<InvoiceHours>;
	#read = 0;
	#shown = $state.raw<HoursDays>({});
	from = $state('');
	to = $state('');
	hours = $state.raw<InvoiceHours>();
	isLoading = $state(false);
	fromError = $state('');
	toError = $state('');
	error = $state('');

	constructor(load: (days: HoursDays) => Promise<InvoiceHours>) {
		this.#load = load;
	}

	get #typed(): HoursDays {
		return { from: this.from || undefined, to: this.to || undefined };
	}

	#refuse(error: unknown): void {
		const details = error instanceof RefusalError ? error.details : undefined;
		this.fromError = details?.from ?? '';
		this.toError = details?.to ?? '';
		if (this.fromError || this.toError) return;
		this.error = error instanceof TypeError ? CONNECTION_PROBLEM : (error as Error).message;
	}

	/**
	Whether the hours on screen are not the ones for the days typed.
	*/
	get isStale(): boolean {
		return this.#typed.from !== this.#shown.from || this.#typed.to !== this.#shown.to;
	}

	/**
	The days the hours on screen are for, in words.
	*/
	get shownWords(): string {
		const { from, to } = this.#shown;
		if (from && to) return `${formatCalendarDay(from)} to ${formatCalendarDay(to)}`;
		if (from) return `From ${formatCalendarDay(from)}`;
		return to ? `Up to ${formatCalendarDay(to)}` : 'All not billed yet';
	}

	/**
	Drops days typed and not shown.
	*/
	keepShown(): void {
		this.from = this.#shown.from ?? '';
		this.to = this.#shown.to ?? '';
		this.fromError = '';
		this.toError = '';
	}

	get choice(): InvoiceHoursChoice {
		return {
			...this.#shown,
			visits: this.hours!.visits.map(({ visitId, kind, minutes }) => ({ visitId, kind, minutes }))
		};
	}

	async read(): Promise<void> {
		const turn = ++this.#read;
		const days = this.#typed;
		this.isLoading = true;
		this.fromError = '';
		this.toError = '';
		this.error = '';
		try {
			const hours = await this.#load(days);
			if (turn !== this.#read) return;
			this.hours = hours;
			this.#shown = days;
		} catch (error) {
			if (turn === this.#read) this.#refuse(error);
		} finally {
			if (turn === this.#read) this.isLoading = false;
		}
	}
}
