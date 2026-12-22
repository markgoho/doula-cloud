import { formatPlannedVisit } from '#lib/dates.js';
import type { VisitOverlap } from '#lib/bff.generated.js';
import { VisitOverlapError } from '#lib/engagementDetail.js';

/**
 * Asks before a Doula is given two Visits at once (#3935). The first save of a
 * plan sends it plainly; when the BFF answers that it overlaps, nothing is
 * saved and `warningFor` that plan has the words to show. Saving the same plan
 * again allows it. `plan` is any string that changes when the day, a time or
 * the Doula does, so a changed plan is asked about afresh.
 */
export class OverlapCheck {
	#warned = $state<{ plan: string; words: string; overlaps: readonly VisitOverlap[] }>();
	readonly #timeZone: () => string;

	constructor(timeZone: () => string) {
		this.#timeZone = timeZone;
	}

	warningFor(plan: string): string | undefined {
		return this.#warned?.plan === plan ? this.#warned.words : undefined;
	}

	overlapsFor(plan: string): readonly VisitOverlap[] {
		return this.#warned?.plan === plan ? this.#warned.overlaps : [];
	}

	reset(): void {
		this.#warned = undefined;
	}

	/**
	 * Runs `write`, and answers whether it saved; `false` means it warned.
	 */
	async save(plan: string, write: (allowOverlap: true | undefined) => Promise<void>): Promise<boolean> {
		try {
			await write(this.warningFor(plan) === undefined ? undefined : true);
			return true;
		} catch (error) {
			if (!(error instanceof VisitOverlapError)) throw error;
			const visits = error.overlaps.map((visit) => `${visit.staffName}, ${formatPlannedVisit(visit, this.#timeZone())}`);
			this.#warned = { plan, words: `Overlaps ${visits.length === 1 ? 'another Visit' : `${visits.length} Visits`}: ${visits.join('; ')}`, overlaps: error.overlaps };
			return false;
		}
	}
}
