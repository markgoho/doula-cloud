/**
 * What the On call page draws from a roster besides each birth's bar (#3669):
 * who holds each birth tonight, and each Doula's days as lanes.
 */
import { barDoulas, barSegments, spanWords } from '#lib/onCallBar.js';
import { gapDays, type OnCallClock } from '#lib/onCallClock.js';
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

/**
Every stretch of one birth goes in one lane, the first where none of them meets what is there.
*/
function inLanes(placed: Placed[]): { items: LaneItem[]; laneCount: number } {
	const lanes: Placed[][] = [];
	const sorted = placed.toSorted((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.key.localeCompare(b.key));
	const laneOf = new Map<string, number>();
	for (const [group, own] of Map.groupBy(sorted, groupOf)) {
		const isFree = (lane: Placed[]) => own.every((item) => lane.every((each) => each.end < item.start || item.end < each.start));
		const found = lanes.findIndex((lane) => isFree(lane));
		if (found === -1) lanes.push([...own]);
		else lanes[found]!.push(...own);
		laneOf.set(group, found === -1 ? lanes.length - 1 : found);
	}
	return { items: sorted.map((item) => ({ ...item, lane: laneOf.get(groupOf(item))! })), laneCount: lanes.length };
}

const groupOf = (item: Placed) => (item.kind === 'away' ? item.key : item.key.split(':', 1)[0]!);

const byDay = (a: string, b: string) => a.localeCompare(b);

type Add = (staffId: string, item: Placed) => void;

function birthItems(row: RosterWindow, roster: Roster, clock: OnCallClock, today: string, names: Map<string, string>, add: Add) {
	const segments = barSegments(
		{
			window: row.window,
			doulas: barDoulas(row.onCall),
			gaps: row.gaps
		},
		{ today, from: roster.from, to: roster.to, clock }
	);
	const held = segments.filter((each) => each.kind === 'doula');
	for (const segment of held) {
		for (const { staffId, name } of segment.holders) {
			names.set(staffId, name);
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

function awayItems(row: RosterWindow, roster: Roster, clock: OnCallClock, names: Map<string, string>, add: Add) {
	for (const gap of row.gaps) {
		names.set(gap.staffId, gap.staffName);
		const days = gapDays(gap, clock);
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
export function doulaLanes(roster: Roster, clock: OnCallClock, today: string): DoulaLanes[] {
	const names = new Map(roster.doulas.map((doula) => [doula.staffId, doula.name]));
	const byDoula = new Map<string, Placed[]>();
	const add: Add = (staffId, item) => {
		const list = byDoula.get(staffId) ?? [];
		if (list.every((each) => each.key !== item.key)) list.push(item);
		byDoula.set(staffId, list);
	};
	for (const row of roster.windows) {
		birthItems(row, roster, clock, today, names, add);
		awayItems(row, roster, clock, names, add);
	}
	return [...byDoula]
		.map(([staffId, placed]) => ({ staffId, name: names.get(staffId)!, ...inLanes(placed) }))
		.toSorted((a, b) => a.name.localeCompare(b.name));
}
