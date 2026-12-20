import type { Fetcher } from '#lib/fetcher.js';
import { coverWords, sendOffer } from '#lib/availableDoulas.js';
import { spanWords, type BarSegment } from '#lib/onCallBar.js';

export interface BackupBirth {
	engagementId: string;
	clientName: string;
	dueDate: string;
	/**
	The days of this birth's own time away that the pressed one touches.
	*/
	start: string;
	end: string;
}

interface BirthWithBar {
	engagementId: string;
	clientName: string;
	dueDate?: string | null;
	segments: readonly BarSegment[];
}

/**
 * The births a backup would cover for the days pressed: each one with a day
 * away and no backup that touches them. A birth with no due date is left out,
 * since an Offer carries the due date.
 */
export function backupBirths(births: readonly BirthWithBar[], hole: { start: string; end: string }): BackupBirth[] {
	return births.flatMap((birth) => {
		const away = birth.segments.filter((segment) => segment.kind === 'away' && segment.start <= hole.end && segment.end >= hole.start);
		const first = away[0];
		if (!first || !birth.dueDate) return [];
		return [
			{
				engagementId: birth.engagementId,
				clientName: birth.clientName,
				dueDate: birth.dueDate,
				start: first.start,
				end: away.at(-1)!.end // #3797: away holds first
			}
		];
	});
}

export interface BackupOutcome {
	sent: string[];
	refused: { engagementId: string; clientName: string; message: string }[];
}

/**
 * One Offer for each birth, sent one after another to the same address. A
 * refusal stops nothing: the rest are still sent, and the outcome says which
 * were and which were not.
 */
export async function sendBackupOffers(
	fetcher: Fetcher,
	practiceId: string,
	births: readonly BackupBirth[],
	email: string,
	details: { feeCents: number; area: string }
): Promise<BackupOutcome> {
	const outcome: BackupOutcome = { sent: [], refused: [] };
	for (const birth of births) {
		try {
			await sendOffer(
				fetcher,
				{ practiceId, engagementId: birth.engagementId, clientName: birth.clientName, dueDate: birth.dueDate },
				{ email },
				{ ...details, words: coverWords(spanWords(birth.start, birth.end)) }
			);
			outcome.sent.push(birth.engagementId);
		} catch (error) {
			outcome.refused.push({ engagementId: birth.engagementId, clientName: birth.clientName, message: (error as Error).message });
		}
	}
	return outcome;
}
