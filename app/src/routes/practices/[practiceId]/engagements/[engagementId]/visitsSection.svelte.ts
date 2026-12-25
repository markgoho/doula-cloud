import { SvelteDate } from 'svelte/reactivity';
import { apiFetchWithSession } from '#lib/api.js';
import { formatCalendarWeekdayDay, formatVisitClock, toDatetimeLocalValue } from '#lib/dates.js';
import {
	loadVisitsPage,
	reassignVisit,
	saveVisitNotes,
	saveVisitPlace,
	saveVisitTiming,
	saveVisitType,
	type Visit,
	type VisitsPage
} from '#lib/engagementDetail.js';
import { PaginatedList } from '#lib/paginatedList.svelte.js';
import { refusingFetcher } from '#lib/refusalView.js';
import { SectionState } from '#lib/sectionState.svelte.js';
import { visitsWithUnsent, type ShownVisit } from '#lib/unsentOverlay.js';
import { wasKept } from '#lib/unsentWrites.svelte.js';
import { addStaffItem, changeStaffItem, markItemDone, removeStaffItem } from '#lib/visitList.js';
import { dayIn, instantFromWall } from '#lib/zonedTime.js';
import type { PageData } from './$types';
import type { EngagementFacts } from './engagementFacts.svelte.js';
import { visitsLine, type LineState, type ReadStatus } from './sectionLines.js';

export interface VisitsScreen {
	facts: Pick<EngagementFacts, 'current' | 'changed' | 'reads'>;
	session: () => PageData['session'];
	reference: () => { practiceId: string; engagementId: string };
}

/**
A Visit's change as the form holds it; `startedAt` is the Practice's wall clock, or empty.
*/
export interface VisitEdit {
	startedAt: string;
	durationMinutes: number | undefined;
	type: Visit['type'];
	place: Visit['place'];
	notes: string;
}

export class VisitsSection {
	readonly #screen: VisitsScreen;
	readonly #read = new SectionState<VisitsPage | undefined>(undefined);
	// The read's `earlier` run alone pages; the rest comes from the first page as it stands.
	readonly #earlier = new PaginatedList<Visit>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadVisitsPage(apiFetchWithSession, this.#screen.reference(), cursor),
		failureMessage: "We couldn't load more Visits."
	});

	readonly #shown = $derived.by(() =>
		visitsWithUnsent(this.#screen.reference().engagementId, {
			upcoming: this.#read.value?.upcoming ?? [],
			earlier: this.#earlier.items
		})
	);

	readonly #line = $derived.by((): LineState => {
		const { last } = this.#read.value ?? {};
		const next = this.#shown.upcoming.some((visit) => visit.unsent) ? this.#shown.upcoming[0] : this.#read.value?.next;
		const { timezone } = this.#screen.session();
		const dayOf = (instant: string) => formatCalendarWeekdayDay(dayIn(new SvelteDate(instant), timezone), timezone);
		let read: ReadStatus = 'loading';
		if (this.#read.error) read = 'failed';
		else if (this.#read.hasSettled) read = 'ready';
		return visitsLine({
			read,
			hasVisits: this.#screen.facts.current.hasVisits || this.#shown.earlier.length + this.#shown.upcoming.length > 0,
			next: next?.scheduledAt
				? { day: dayOf(next.scheduledAt), clock: formatVisitClock({ scheduledAt: next.scheduledAt, scheduledEndAt: next.scheduledEndAt }, timezone) }
				: undefined,
			last: last?.scheduledAt ? dayOf(last.scheduledAt) : undefined
		});
	});

	// The acts on the list for the next Visit (#3934), named as `VisitList` takes them.
	readonly listActs = {
		onAdd: async (text: string): Promise<void> => {
			await addStaffItem(apiFetchWithSession, this.#screen.reference(), text);
			await this.#screen.facts.changed('visitListChanged');
		},
		onChange: async (itemId: string, words: { text: string; was: string }): Promise<void> => {
			await changeStaffItem(apiFetchWithSession, this.#screen.reference(), itemId, words);
			await this.#screen.facts.changed('visitListChanged');
		},
		onRemove: async (itemId: string): Promise<void> => {
			await removeStaffItem(apiFetchWithSession, this.#screen.reference(), itemId);
			await this.#screen.facts.changed('visitListChanged');
		},
		onMarkDone: async (itemId: string): Promise<void> => {
			await markItemDone(apiFetchWithSession, this.#screen.reference(), itemId);
			await this.#screen.facts.changed('visitListChanged');
		},
		onMovedOn: (): Promise<void> => this.#screen.facts.changed('visitListMovedOn')
	};

	/**
	 * Sends what `edit` leaves different from the Visit, one write per field
	 * (timing #3472, type #3870, place #3865, notes #251), so a field left
	 * alone sends nothing and a refusal stops the rest. `submit` runs the
	 * sends inside the form; whatever was written is then read again, once the
	 * service has it. Answers whether anything was.
	 */
	change = async (visit: Visit, edit: VisitEdit, submit: (send: () => Promise<void>) => Promise<void>): Promise<boolean> => {
		const reference = this.#screen.reference();
		const { timezone } = this.#screen.session();
		const refusing = refusingFetcher(apiFetchWithSession);
		const startedAt = edit.startedAt ? instantFromWall(edit.startedAt, timezone).toISOString() : undefined;
		const isStartChanged = edit.startedAt !== toDatetimeLocalValue(visit.startedAt, timezone);
		const was = {
			startedAt: visit.startedAt,
			durationMinutes: visit.durationMinutes,
			type: visit.type,
			place: visit.place,
			notes: visit.notes
		};
		const isDurationChanged = edit.durationMinutes !== visit.durationMinutes;
		const written = { any: false };
		const isKept = await wasKept(() => submit(async () => {
			if (isStartChanged || isDurationChanged) {
				await saveVisitTiming(refusing, reference, visit.visitId, {
					startedAt: isStartChanged ? startedAt : undefined,
					durationMinutes: isDurationChanged ? edit.durationMinutes : undefined,
					clear: [
						...(isStartChanged && !startedAt ? (['startedAt'] as const) : []),
						...(isDurationChanged && edit.durationMinutes === undefined ? (['durationMinutes'] as const) : [])
					]
				}, was);
				written.any = true;
			}
			if (edit.type !== visit.type) {
				await saveVisitType(refusing, reference, visit.visitId, edit.type, was);
				written.any = true;
			}
			if (edit.place && edit.place !== visit.place) {
				await saveVisitPlace(refusing, reference, visit.visitId, edit.place, was);
				written.any = true;
			}
			if (edit.notes !== (visit.notes ?? '')) {
				await saveVisitNotes(refusing, reference, visit.visitId, edit.notes, was);
				written.any = true;
			}
		}));
		if (!isKept && written.any) await this.#screen.facts.changed('visitChanged');
		return written.any;
	};

	/**
	 * `submit` runs the send inside the form, which decides whether an overlap
	 * is allowed; a send that goes through is then read again. The send answers
	 * with the Staff ids the BFF emailed.
	 */
	reassign = async (
		visitId: string,
		staffId: string,
		submit: (send: (allowOverlap: true | undefined) => Promise<string[]>) => Promise<void>
	): Promise<void> => {
		const written = { any: false };
		await submit(async (allowOverlap) => {
			const emailed = await reassignVisit(apiFetchWithSession, this.#screen.reference(), visitId, { staffId, allowOverlap });
			written.any = true;
			return emailed;
		});
		if (written.any) await this.#screen.facts.changed('visitReassigned');
	};

	// The Add and Move drawers are the Schedule's too, and send their own write.
	saved = (change: 'visitAdded' | 'visitMoved'): Promise<void> => this.#screen.facts.changed(change);

	constructor(screen: VisitsScreen) {
		this.#screen = screen;
		screen.facts.reads({ visits: () => this.load() });
	}

	async load(): Promise<void> {
		let drawnVisits = 0;
		await this.#read.load(() => loadVisitsPage(apiFetchWithSession, this.#screen.reference(), ''), "We couldn't load the Visits.", {
			hold: 'visits',
			apply: (first) => {
				this.#earlier.reset({ ...first, items: first.earlier });
				drawnVisits = first.earlier.length;
			},
			canRedraw: () => !this.#earlier.isLoadingMore && this.#earlier.items.length <= drawnVisits
		});
	}

	get hasSettled(): boolean {
		return this.#read.hasSettled;
	}

	/**
	A read after the first one failed: the Visits drawn stand, and may not be as they are.
	*/
	get isOutOfDate(): boolean {
		return this.#read.isOutOfDate;
	}

	get error(): string {
		return this.#read.errorInPlace;
	}

	/**
	Every Visit still to come and every unscheduled one, as the first page of the read names them.
	*/
	get upcoming(): ShownVisit[] {
		return this.#shown.upcoming;
	}

	/**
	The Visits before now, newest first, as far as they are read.
	*/
	get before(): ShownVisit[] {
		return this.#shown.earlier;
	}

	get earlier(): Pick<PaginatedList<Visit>, 'hasMore' | 'isLoadingMore' | 'loadMoreError' | 'loadMore'> {
		return this.#earlier;
	}

	/**
	The open items of the list for the next Visit (#3934), while no Visit is to come.
	*/
	get waitingListItems(): NonNullable<Visit['listItems']> {
		return this.#read.value?.waitingListItems ?? [];
	}

	/**
	The BFF's own "last" (#2991): the newest Visit that has happened.
	*/
	get lastVisit(): Visit | undefined {
		return this.#read.value?.last;
	}

	get line(): LineState {
		return this.#line;
	}
}
