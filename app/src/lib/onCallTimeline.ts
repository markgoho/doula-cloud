/**
 * What the On call page draws from a roster besides each birth's bar (#3669):
 * who holds each birth tonight, and each Doula's days as lanes.
 */
import { barSegments, gapDays, spanWords } from '#lib/onCallBar.js';
import type { Roster, RosterWindow } from '#lib/onCall.js';

export interface TonightHolderCard {
	staffId: string;
	name: string;
	births: { engagementId: string; clientName: string }[];
}

export interface TonightRead {
	holders: TonightHolderCard[];
	nobody: RosterWindow[];
}

/**
 * Who is on call tonight, one card for each person with the births they
 * hold, and each birth nobody holds. Born of the roster read for today.
 */
export function tonightOf(roster: Roster | undefined): TonightRead {
	const holders = new Map<string, TonightHolderCard>();
	const rows = (roster?.windows ?? []).filter((row) => row.tonight !== undefined);
	for (const row of rows) {
		for (const holder of row.tonight!.holders) {
			const card = holders.get(holder.staffId) ?? { staffId: holder.staffId, name: holder.name, births: [] };
			card.births.push({ engagementId: row.engagementId, clientName: row.clientName });
			holders.set(holder.staffId, card);
		}
	}
	return {
		holders: holders.values().toArray().toSorted((a, b) => a.name.localeCompare(b.name)),
		nobody: rows.filter((row) => row.tonight!.isNobody)
	};
}

export interface LaneItem {
	key: string;
	kind: 'birth' | 'away';
	start: string;
	end: string;
	label: string;
	text: string;
	lane: number;
}

export interface DoulaLanes {
	staffId: string;
	name: string;
	items: LaneItem[];
	laneCount: number;
}

interface Placed {
	key: string;
	kind: 'birth' | 'away';
	start: string;
	end: string;
	label: string;
	text: string;
}

function inLanes(placed: Placed[]): { items: LaneItem[]; laneCount: number } {
	const ends: string[] = [];
	const items = placed
		.toSorted((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.key.localeCompare(b.key))
		.map((item) => {
			let lane = ends.findIndex((end) => end < item.start);
			if (lane === -1) lane = ends.length;
			ends[lane] = item.end;
			return { ...item, lane };
		});
	return { items, laneCount: Math.max(ends.length, 1) };
}

const byDay = (a: string, b: string) => a.localeCompare(b);

type Add = (staffId: string, item: Placed) => void;

function birthItems(row: RosterWindow, roster: Roster, timeZone: string, today: string, names: Map<string, string>, add: Add) {
	const segments = barSegments(
		{
			window: row.window,
			doulas: row.onCall.map((doula) => ({ staffId: doula.staffId, name: doula.name, from: doula.from, to: doula.to })),
			gaps: row.gaps
		},
		{ today, from: roster.from, to: roster.to, timeZone }
	);
	const held = segments.filter((each) => each.kind === 'doula');
	for (const segment of held) {
		for (const [index, staffId] of segment.staffIds.entries()) {
			names.set(staffId, segment.names[index]!); // #3797: names run parallel to staffIds
			add(staffId, {
				key: `${row.engagementId}:${segment.start}`,
				kind: 'birth',
				start: segment.start,
				end: segment.end,
				label: row.clientName,
				text: `${row.clientName}, ${spanWords(segment.start, segment.end)}`
			});
		}
	}
}

function awayItems(row: RosterWindow, roster: Roster, timeZone: string, names: Map<string, string>, add: Add) {
	for (const gap of row.gaps) {
		names.set(gap.staffId, gap.staffName);
		const days = gapDays(gap, timeZone);
		const start = [days.start, roster.from].toSorted(byDay).at(-1)!;
		const end = [days.end, roster.to].toSorted(byDay).at(0)!;
		if (start <= end) {
			add(gap.staffId, { key: `away:${start}:${end}`, kind: 'away', start, end, label: 'Away', text: `Away, ${spanWords(start, end)}` });
		}
	}
}

/**
 * Each Doula's days in the range, from the same segments each birth's bar is
 * drawn from, so the two views agree about who is covering: a birth for each
 * stretch she holds and her time away, two at once in two lanes. Doulas with
 * nothing in the range have no row.
 */
export function doulaLanes(roster: Roster, timeZone: string, today: string): DoulaLanes[] {
	const names = new Map(roster.doulas.map((doula) => [doula.staffId, doula.name]));
	const byDoula = new Map<string, Placed[]>();
	const add: Add = (staffId, item) => {
		const list = byDoula.get(staffId) ?? [];
		if (list.every((each) => each.key !== item.key)) list.push(item);
		byDoula.set(staffId, list);
	};
	for (const row of roster.windows) {
		birthItems(row, roster, timeZone, today, names, add);
		awayItems(row, roster, timeZone, names, add);
	}
	return [...byDoula]
		.map(([staffId, placed]) => ({ staffId, name: names.get(staffId)!, ...inLanes(placed) }))
		.toSorted((a, b) => a.name.localeCompare(b.name));
}
