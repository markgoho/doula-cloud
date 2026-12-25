import type { VisitValues } from '#lib/bff.generated.js';
import { formatPlannedVisit, formatScheduledVisit } from '#lib/dates.js';
import { visitPlaceLabel, visitTypeLabel } from '#lib/engagementDetail.js';
import { lengthWords } from '#lib/hours.js';
import { bodyOf, type UnsentWrite } from '#lib/unsentWrites.svelte.js';

/*
 * What a write that is not sent yet is about, and what it says, for the page that
 * lists them (#1933).
 */

const NOTHING = 'Nothing';

const isStart = (write: UnsentWrite) => 'startedAt' in bodyOf(write);

export function kindWords(write: UnsentWrite): string {
	switch (write.kind) {
		case 'visit': {
			return 'New Visit';
		}
		case 'message': {
			return 'Message';
		}
		case 'notes': {
			return 'Visit notes';
		}
		case 'timing': {
			return isStart(write) ? 'Visit start' : 'Visit length';
		}
		case 'type': {
			return 'Visit type';
		}
		case 'place': {
			return 'Visit place';
		}
		default: {
			return 'Visit day and time';
		}
	}
}

/**
What `values` holds of the field a write is about.
*/
export function valueWords(write: UnsentWrite, values: VisitValues, timeZone: string): string {
	switch (write.kind) {
		case 'notes': {
			return values.notes || NOTHING;
		}
		case 'timing': {
			if (isStart(write)) return values.startedAt ? formatScheduledVisit(values.startedAt, timeZone) : NOTHING;
			return values.durationMinutes === undefined ? NOTHING : lengthWords(values.durationMinutes);
		}
		case 'type': {
			return visitTypeLabel(values.type ?? '');
		}
		case 'place': {
			return values.place ? visitPlaceLabel(values.place) : NOTHING;
		}
		default: {
			return formatPlannedVisit(values, timeZone);
		}
	}
}

/**
What the write itself says.
*/
export function writtenWords(write: UnsentWrite, timeZone: string): string {
	const body = bodyOf(write);
	return write.kind === 'message' ? String(body.body) : valueWords(write, body, timeZone);
}
