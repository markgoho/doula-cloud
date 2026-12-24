import type { HoursKind } from '#lib/hours.js';

export interface HourVisit {
	visitId: string;
	minutes: number;
	kind: HoursKind;
	/**
	Stands in place of what the minutes and kind say.
	*/
	words?: string;
	/**
	The Visit's day in the reader's words, and the instant under it; a Visit with no date has neither.
	*/
	when?: string;
	at?: string;
	name: string;
	personId?: string;
	pictureOf?: string;
}
