import type { IconName } from '#lib/components/atoms/Icon/manifest.js';

export interface ActivityLogLine {
	/**
	The instant, kept as the `<time>`'s machine-readable value.
	*/
	at: string;
	icon: IconName;
	/**
	What happened, a finished sentence.
	*/
	text: string;
	who: string;
	/**
	Every item the sentence counted rather than named, each list behind
	a disclosure under it.
	*/
	lists?: readonly ActivityLogList[];
}

export interface ActivityLogList {
	summary: string;
	items: readonly string[];
}
