import { STATE_NAMES } from '#lib/states.js';

// What the page reads at build time (#3093): the newest of the dated files
// scripts/doula-registers.ts writes. The page never calls the API.

export interface Tally {
	any: number;
	primary: number;
}

export interface StateCounts {
	organizations: Tally;
	individuals: Tally;
}

export interface RegisterCounts {
	ranOn: string;
	requests: number;
	splits: string[];
	unresolved: string[];
	skippedWithoutDoulaCode: number;
	totals: StateCounts;
	byState: Record<string, StateCounts>;
}

export function newest(files: Record<string, RegisterCounts>): RegisterCounts {
	const latest = Object.entries(files).toSorted(([a], [b]) => a.localeCompare(b)).at(-1);
	if (latest === undefined) throw new Error('No doula-registers-<date>.json under src/lib/data.');
	return latest[1];
}

export const counts = newest(
	import.meta.glob<RegisterCounts>('../../lib/data/doula-registers-*.json', { eager: true, import: 'default' })
);

export { STATE_NAMES } from '#lib/states.js';

const KNOWN_CODES = new Set(Object.keys(STATE_NAMES));

export function stateRows(byState: Record<string, StateCounts>): { code: string; name: string; counts: StateCounts }[] {
	return Object.entries(byState)
		.filter(([code]) => KNOWN_CODES.has(code))
		.map(([code, stateCounts]) => ({ code, name: STATE_NAMES[code] ?? code, counts: stateCounts }))
		.toSorted((a, b) => a.name.localeCompare(b.name));
}

export function otherAddresses(byState: Record<string, StateCounts>): StateCounts {
	const other: StateCounts = { organizations: { any: 0, primary: 0 }, individuals: { any: 0, primary: 0 } };
	for (const [code, c] of Object.entries(byState)) {
		if (KNOWN_CODES.has(code)) continue;
		for (const kind of ['organizations', 'individuals'] as const) {
			other[kind].any += c[kind].any;
			other[kind].primary += c[kind].primary;
		}
	}
	return other;
}

export function formatCount(n: number): string {
	return n.toLocaleString('en-US');
}
