import { CONNECTION_PROBLEM, RefusalError } from './formErrors.js';
import type { HoursDays, InvoiceHours, InvoiceHoursChoice } from './invoiceHours.js';

/**
The hours an Invoice is about to bill: the days typed, and what those days hold once they are read.
*/
export class HoursFill {
	readonly #load: (days: HoursDays) => Promise<InvoiceHours>;
	#read = 0;
	#shown: HoursDays = {};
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
		if (error instanceof TypeError) this.error = CONNECTION_PROBLEM;
		else this.error = error instanceof Error ? error.message : 'We could not load the hours worked.';
	}

	/**
	Whether the hours on screen are not the ones for the days typed.
	*/
	get isStale(): boolean {
		return this.#typed.from !== this.#shown.from || this.#typed.to !== this.#shown.to;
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
