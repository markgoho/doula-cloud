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

export interface Properties {
	lines: readonly ActivityLogLine[];
	timeZone: string;
	/**
	 * The level of each day's heading: 3 under a section's own heading, 2 on a
	 * screen whose title is its only heading above the log.
	 */
	dayLevel?: 2 | 3;
	/**
	 * A set of links that narrows the log by kind (#2755), drawn above it.
	 * The current one takes `aria-current="true"` and the chip's applied style; `onPick` runs as a link is followed, for a caller
	 * that navigates without a reload.
	 */
	kinds?: {
		current: string;
		options: readonly { kind: string; label: string; href: string }[];
		onPick?: (kind: string, event: MouseEvent) => void;
	};
	/**
	 * A log read a page at a time: "Load more" under it, a failed page's
	 * message above that button, and focus on the first new line once the
	 * page lands.
	 */
	more?: {
		hasMore: boolean;
		isLoading: boolean;
		error: string;
		onLoadMore: () => void;
	};
}
