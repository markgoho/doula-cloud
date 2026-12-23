import { apiFetchWithSession } from '#lib/api.js';
import { saveVisitTiming } from '#lib/engagementDetail.js';
import { loadHours, saveVisitHoursKind, type EngagementHours, type HoursKind } from '#lib/hours.js';
import { refusingFetcher } from '#lib/refusalView.js';
import { SectionState } from '#lib/sectionState.svelte.js';
import type { EngagementFacts } from './engagementFacts.svelte.js';
import { hoursLine, type LineState, type ReadStatus } from './sectionLines.js';

export interface HoursScreen {
	facts: Pick<EngagementFacts, 'opened' | 'changed' | 'reads'>;
	reference: () => { practiceId: string; engagementId: string };
}

export class HoursSection {
	readonly #screen: HoursScreen;
	readonly #read = new SectionState<EngagementHours | undefined>(undefined);

	readonly #line = $derived.by((): LineState => {
		let read: ReadStatus = 'loading';
		if (this.#read.error) read = 'failed';
		else if (this.#read.hasSettled) read = 'ready';
		const { balances = [], missing = [], ended = false } = this.#read.value ?? {};
		return hoursLine({ read, balances, missingCount: missing.length, isEnded: ended });
	});

	load = async (): Promise<void> => {
		if (!this.#screen.facts.opened.hasHours) return;
		await this.#read.load(() => loadHours(apiFetchWithSession, this.#screen.reference()), 'We could not load the Hours.', { hold: 'hours' });
	};

	recordLength = async (visitId: string, durationMinutes: number): Promise<void> => {
		await saveVisitTiming(refusingFetcher(apiFetchWithSession), this.#screen.reference(), visitId, { durationMinutes });
		await this.#screen.facts.changed('visitHoursChanged');
	};

	setKind = async (visitId: string, kind: Exclude<HoursKind, 'any'>): Promise<void> => {
		await saveVisitHoursKind(apiFetchWithSession, this.#screen.reference(), visitId, kind);
		await this.#screen.facts.changed('visitHoursChanged');
	};

	constructor(screen: HoursScreen) {
		this.#screen = screen;
		screen.facts.reads({ hours: () => this.load() });
	}

	get hours(): EngagementHours | undefined {
		return this.#read.value;
	}

	get hasSettled(): boolean {
		return this.#read.hasSettled;
	}

	get isOutOfDate(): boolean {
		return this.#read.isOutOfDate;
	}

	get error(): string {
		return this.isOutOfDate ? '' : this.#read.error;
	}

	get line(): LineState {
		return this.#line;
	}
}
