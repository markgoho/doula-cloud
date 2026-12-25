import { apiFetchWithSession } from '#lib/api.js';
import { saveVisitTiming } from '#lib/engagementDetail.js';
import { loadHours, saveVisitHoursKind, type EngagementHours, type HoursKind } from '#lib/hours.js';
import { refusingFetcher } from '#lib/refusalView.js';
import { SectionState } from '#lib/sectionState.svelte.js';
import { wasKept } from '#lib/unsentWrites.svelte.js';
import type { EngagementFacts } from './engagementFacts.svelte.js';
import { hoursLine, type LineState, type ReadStatus } from './sectionLines.js';

export interface HoursScreen {
	facts: Pick<EngagementFacts, 'opened' | 'changed' | 'reads'>;
	reference: () => { practiceId: string; engagementId: string };
}

export class HoursSection {
	readonly #screen: HoursScreen;

	readonly #line = $derived.by((): LineState => {
		let read: ReadStatus = 'loading';
		if (this.read.error) read = 'failed';
		else if (this.read.hasSettled) read = 'ready';
		const { balances = [], missing = [], ended = false } = this.read.value ?? {};
		return hoursLine({ read, balances, missingCount: missing.length, isEnded: ended });
	});

	readonly read = new SectionState<EngagementHours | undefined>(undefined);

	load = async (): Promise<void> => {
		if (!this.#screen.facts.opened.hasHours) return;
		await this.read.load(() => loadHours(apiFetchWithSession, this.#screen.reference()), "We couldn't load the Hours.", { hold: 'hours' });
	};

	/**
	Answers whether the device kept the length in place of the service having it: then it is read again once it is sent.
	*/
	recordLength = async (visitId: string, durationMinutes: number): Promise<boolean> => {
		const isKept = await wasKept(() =>
			saveVisitTiming(refusingFetcher(apiFetchWithSession), this.#screen.reference(), visitId, { durationMinutes })
		);
		if (!isKept) await this.#screen.facts.changed('visitHoursChanged');
		return isKept;
	};

	setKind = async (visitId: string, kind: Exclude<HoursKind, 'any'>): Promise<void> => {
		await saveVisitHoursKind(apiFetchWithSession, this.#screen.reference(), visitId, kind);
		await this.#screen.facts.changed('visitHoursChanged');
	};

	constructor(screen: HoursScreen) {
		this.#screen = screen;
		screen.facts.reads({ hours: () => this.load() });
	}

	get line(): LineState {
		return this.#line;
	}
}
