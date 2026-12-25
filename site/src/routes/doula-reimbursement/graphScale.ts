export interface DatedCount {
	date: string;
	doulas: number;
}

export interface GraphLine {
	counts: DatedCount[];
	// True for a line across time with no count in it, which is drawn dashed.
	isGap?: boolean;
}

// The words beside a dot: the count itself, and what it is when that needs saying.
export interface GraphWords {
	count: DatedCount;
	side: 'above' | 'below';
	from: 'start' | 'end';
	text?: string;
}

export interface Scale {
	// How far along the graph a date sits, in percent from its left edge.
	across: (date: string) => number;
	// How far down the graph a count sits, in percent from its top edge.
	down: (doulas: number) => number;
	// Counts as the `points` of an SVG line, in a 100 by 100 box.
	linePoints: (counts: DatedCount[]) => string;
}

/**
 * Places dates and counts on a graph that runs from `start` to `end` and from zero to `ceiling`.
 */
export function scaleOf(start: string, end: string, ceiling: number): Scale {
	const from = Date.parse(start);
	const span = Date.parse(end) - from;
	const across = (date: string) => ((Date.parse(date) - from) / span) * 100;
	const down = (doulas: number) => (1 - doulas / ceiling) * 100;
	return {
		across,
		down,
		linePoints: (counts) =>
			counts.map(({ date, doulas }) => `${across(date).toFixed(2)},${down(doulas).toFixed(2)}`).join(' ')
	};
}
