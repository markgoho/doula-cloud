import { addDays } from '#lib/dayRange.js';
import { soleOf, type NonEmpty } from '#lib/nonEmpty.js';
import { gapDays, type OnCallClock } from '#lib/onCallClock.js';
import type { CoverageGap, DayRange } from '#lib/onCall.js';

export interface BarDoula {
	staffId: string;
	name: string;
	from: string;
	to: string;
}

/**
One entry for each run of days a Doula holds.
*/
export function barDoulas(doulas: readonly { staffId: string; name: string; days: readonly DayRange[] }[]): BarDoula[] {
	return doulas.flatMap(({ staffId, name, days }) => days.map(({ start, end }) => ({ staffId, name, from: start, to: end })));
}

export type BarGap = Pick<CoverageGap, 'id' | 'staffId' | 'startsAt' | 'endsAt' | 'coveringStaffId' | 'coveringStaffName'>;

/**
 * What one birth's bar is drawn from: the days it is on call (`window`),
 * who is on call within them, and the times a Doula cannot be reached.
 * The roster's `RosterWindow` and the Engagement panel's `EngagementOnCall`
 * both reduce to it.
 */
export interface BarSource {
	window: DayRange;
	doulas: readonly BarDoula[];
	gaps: readonly BarGap[];
}

export type BarSegmentKind = 'doula' | 'nobody' | 'away';

export interface SegmentHolder {
	staffId: string;
	name: string;
}

interface SegmentBase {
	start: string;
	end: string;
	/**
	The id whose hue colors the segment: the Doula's, or the Client's when one Doula holds every birth.
	*/
	hueId?: string;
	/**
	The gap rows an "away" segment is made of, so filling it can name each.
	*/
	gapIds: string[];
	coveringFor?: string;
	/**
	Set where the same people, or nobody, still have the day after the last one drawn: the segment's end is only the drawing's.
	*/
	runsOn?: true;
}

export interface DoulaSegment extends SegmentBase {
	kind: 'doula';
	holders: NonEmpty<SegmentHolder>;
}

interface NobodySegment extends SegmentBase {
	kind: 'nobody';
	holders: [];
}

interface AwaySegment extends SegmentBase {
	kind: 'away';
	holders: [];
}

export type HoleSegment = NobodySegment | AwaySegment;

export type BarSegment = DoulaSegment | HoleSegment;

export interface BarOptions {
	today: string;
	from?: string;
	to: string;
	clock: OnCallClock;
	clientHueId?: string;
}

/**
A day as "Dec 30": the bar spans weeks, so the year never says anything.
*/
export function shortDay(day: string): string {
	return new Date(Date.parse(day) + 12 * 3_600_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); // dates:ignore: an axis day with no year, which no dates.ts formatter prints
}

const dayKey = (staffIds: string[]) => staffIds.toSorted((a, b) => a.localeCompare(b)).join(',');

interface DatedGap {
	gap: BarGap;
	days: DayRange;
}

interface Holders {
	holders: Map<string, string>;
	awayGapIds: string[];
	coveringFor: Map<string, string>;
}

function holdersOn(day: string, doulas: readonly BarDoula[], gaps: readonly DatedGap[]): Holders {
	const found: Holders = { holders: new Map(), awayGapIds: [], coveringFor: new Map() };
	const onCall = doulas.filter((each) => each.from <= day && day <= each.to);
	for (const doula of onCall) {
		const own = gaps.find((each) => each.gap.staffId === doula.staffId && each.days.start <= day && day <= each.days.end);
		if (!own) {
			found.holders.set(doula.staffId, doula.name);
		} else if (own.gap.coveringStaffId) {
			found.holders.set(own.gap.coveringStaffId, own.gap.coveringStaffName ?? '');
			found.coveringFor.set(own.gap.coveringStaffId, doula.staffId);
		} else {
			found.awayGapIds.push(own.gap.id);
		}
	}
	return found;
}

function onDay(day: string, doulas: readonly BarDoula[], gaps: readonly DatedGap[]) {
	const { holders, awayGapIds, coveringFor } = holdersOn(day, doulas, gaps);
	const staffIds = holders.keys().toArray();
	const holding = holders.entries().map(([staffId, name]) => ({ staffId, name })).toArray();
	const holeKind: HoleSegment['kind'] = awayGapIds.length > 0 ? 'away' : 'nobody';
	const key = `${holding.length > 0 ? 'doula' : holeKind}:${dayKey(staffIds)}:${dayKey(awayGapIds)}`;
	return { key, holding, holeKind, staffIds, awayGapIds, coveringFor };
}

export function barSegments(source: BarSource, options: BarOptions): BarSegment[] {
	const first = options.from ?? options.today;
	const gaps = source.gaps.map((gap) => ({ gap, days: gapDays(gap, options.clock) }));
	const segments: BarSegment[] = [];
	let open: { segment: BarSegment; key: string } | undefined;
	for (let day = first; day <= options.to; day = addDays(day, 1)) {
		if (day < source.window.start || day > source.window.end) {
			open = undefined;
		} else {
			const { key, holding, holeKind, staffIds, awayGapIds, coveringFor } = onDay(day, source.doulas, gaps);
			if (open?.key === key) {
				open.segment.end = day;
			} else {
				const onlyStaffId = soleOf(staffIds);
				const shared = {
					start: day,
					end: day,
					gapIds: awayGapIds,
					coveringFor: onlyStaffId === undefined ? undefined : coveringFor.get(onlyStaffId)
				};
				const [firstHolder, ...otherHolders] = holding;
				const segment: BarSegment = firstHolder
					? { ...shared, kind: 'doula', holders: [firstHolder, ...otherHolders], hueId: options.clientHueId ?? firstHolder.staffId }
					: { ...shared, kind: holeKind, holders: [] };
				segments.push(segment);
				open = { segment, key };
			}
		}
	}
	const after = addDays(options.to, 1);
	// A hole's next day is not asked who holds it: a Doula whose days begin then may not be in the read.
	if (open && after <= source.window.end && (open.segment.kind !== 'doula' || onDay(after, source.doulas, gaps).key === open.key)) {
		open.segment.runsOn = true;
	}
	return segments;
}

export const isHole = (segment: BarSegment): segment is HoleSegment => segment.kind !== 'doula';

const DAY_MS = 86_400_000;

function offsetOf(from: string, day: string): number {
	return Math.round((Date.parse(day) - Date.parse(from)) / DAY_MS);
}

const HIT_TARGET = 44;
const SHORTEST_STRETCH = 12;
const SHORTEST_PRESSED = 28;
const LEAST_KEPT = 1 / 3;

const sumOf = (widths: readonly number[]) => widths.reduce((all, width) => all + width, 0);

function wantedByDay(segments: readonly BarSegment[], from: string, total: number, shortest: number): number[] {
	const wanted = Array.from({ length: total }, () => 0);
	for (const segment of segments) {
		const start = offsetOf(from, segment.start);
		const days = offsetOf(segment.start, segment.end) + 1;
		const each = (isHole(segment) ? HIT_TARGET : shortest) / days;
		for (let day = start; day < start + days; day += 1) wanted[day] = Math.max(wanted[day]!, each);
	}
	return wanted;
}

function dayWidths(wanted: readonly number[], lane: number): number[] {
	const even = lane / wanted.length;
	const floor = even * LEAST_KEPT;
	const most = wanted.map((width) => Math.max(width, floor));
	if (sumOf(most) > lane) {
		const least = wanted.map((width) => Math.max(Math.min(width, even), floor));
		const share = (lane - sumOf(least)) / (sumOf(most) - sumOf(least));
		return least.map((width, day) => width + (most[day]! - width) * share);
	}
	let rest = even;
	let widened: number[] = [];
	for (let next = wanted.filter((width) => width > rest); next.length > widened.length; next = wanted.filter((width) => width > rest)) {
		widened = next;
		rest = (lane - sumOf(widened)) / (wanted.length - widened.length);
	}
	return wanted.map((width) => Math.max(width, rest));
}

export interface BarScale {
	startOf: (day: string) => number;
	middleOf: (day: string) => number;
	spanOf: (segment: Pick<BarSegment, 'start' | 'end'>) => { left: number; width: number };
}

/**
Where each day is drawn on a lane this many pixels wide, in percent of it. The days of a short gap or stretch are widened until it can be pressed or seen (a stretch wider still where stretches are pressed), and the other days share what is left: so the dates over a bar, and every bar under them, take one scale.
*/
export function barScale(segments: readonly BarSegment[], from: string, to: string, lane: number, isStretchPressed = false): BarScale {
	const total = offsetOf(from, to) + 1;
	const shortest = isStretchPressed ? SHORTEST_PRESSED : SHORTEST_STRETCH;
	const widths = lane === 0 ? Array.from({ length: total }, () => 1) : dayWidths(wantedByDay(segments, from, total, shortest), lane);
	const whole = sumOf(widths);
	const startAt = (offset: number) => (sumOf(widths.slice(0, offset)) / whole) * 100;
	const startOf = (day: string) => startAt(offsetOf(from, day));
	const endOf = (day: string) => startAt(offsetOf(from, day) + 1);
	return {
		startOf,
		middleOf: (day) => (startOf(day) + endOf(day)) / 2,
		spanOf: ({ start, end }) => ({ left: startOf(start), width: endOf(end) - startOf(start) })
	};
}

export interface AxisLabel {
	day: string;
	label: string;
	left: number;
}

export interface AxisRoom {
	lane: number;
	label: number;
}

/**
A label for every week from the first day, "Tonight" for the on-call day it is now; every second or fourth week once the range is long, and none that would touch the one before it.
*/
export function axisLabels(from: string, to: string, today: string, scale: BarScale, room?: AxisRoom): AxisLabel[] {
	const total = offsetOf(from, to) + 1;
	const labels: AxisLabel[] = [];
	const stride = total > 70 ? 28 : (total > 35 ? 14 : 7);
	let clear = 0;
	for (let index = 0; index < total; index += stride) {
		const day = addDays(from, index);
		const left = scale.startOf(day);
		const drawnAt = room ? Math.min((left / 100) * room.lane, room.lane - room.label) : left;
		if (index === 0 || drawnAt >= clear) {
			labels.push({ day, label: day === today ? 'Tonight' : shortDay(day), left });
			clear = drawnAt + (room?.label ?? 0);
		}
	}
	return labels;
}

const firstName = (name: string) => name.split(' ', 1).join('');
const withInitial = (name: string) => `${firstName(name)} ${name.trim().split(/\s+/).at(-1)![0]}.`;

/**
The shortest form of a name that no other name on the bar shares: "Maya", then "Maya O.", then the whole name.
*/
export function shortNameAmong(name: string, names: readonly string[]): string {
	const others = names.filter((each) => each !== name);
	const isOwn = (form: (each: string) => string) => others.every((each) => form(each) !== form(name));
	if (isOwn(firstName)) return firstName(name);
	return isOwn(withInitial) ? withInitial(name) : name;
}

const isStretch = (segment: BarSegment): segment is DoulaSegment => segment.kind === 'doula';

/**
What a Doula's stretch may be named, longest first, with everybody who shares it in each form.
*/
export function stretchNames(segment: DoulaSegment, segments: readonly BarSegment[]): string[] {
	const names = segments.filter((each) => isStretch(each)).flatMap((each) => each.holders.map((holder) => holder.name));
	const own = segment.holders.map((holder) => holder.name);
	return [own.join(' and '), own.map((name) => shortNameAmong(name, names)).join(' and ')];
}

export interface StretchKey {
	id: string;
	hueId?: string;
	name: string;
	days: string[];
	/**
	Whether nobody holds more of this bar.
	*/
	isMost: boolean;
}

export const stretchKeyId = (segment: BarSegment): string => dayKey(segment.holders.map((holder) => holder.staffId));

/**
One line for each Doula, or Doulas sharing, with a stretch whose dates are not on the bar: the whole name and every day held on this bar.
*/
export function stretchKeys(segments: readonly BarSegment[], isDated: (segment: DoulaSegment) => boolean, from?: string): StretchKey[] {
	const stretches = segments.filter((each) => isStretch(each));
	const undated = new Set(stretches.filter((each) => !isDated(each)).map((each) => stretchKeyId(each)));
	const held = Map.groupBy(stretches, (each) => stretchKeyId(each));
	const daysIn = (each: readonly BarSegment[]) => each.reduce((sum, { start, end }) => sum + offsetOf(start, end) + 1, 0);
	const most = held.entries().toArray().toSorted(([, a], [, b]) => daysIn(b) - daysIn(a))[0]?.[0];
	return undated
		.values()
		.map((id) => {
			const own = held.get(id)!;
			return {
				id,
				hueId: own[0]!.hueId,
				name: own[0]!.holders.map((holder) => holder.name).join(' and '),
				days: spanList(own, from),
				isMost: id === most
			};
		})
		.toArray();
}

/**
One line for the times nobody is on call, and one for the only Doula's own time away, where any of them has no dates on the bar.
*/
export function holeKeys(segments: readonly BarSegment[], isDated: (segment: HoleSegment) => boolean, options: WordsOptions): { name: string; days: string[] }[] {
	const holes = segments.filter((each) => isHole(each));
	return Map.groupBy(holes, (each) => (options.isSolo && each.kind === 'away' ? 'Away' : 'Nobody on call'))
		.entries()
		.filter(([, own]) => own.some((each) => !isDated(each)))
		.map(([name, own]) => ({ name, days: spanList(own, options.from) }))
		.toArray();
}

export function spanWords(start: string, end: string): string {
	return start === end ? shortDay(start) : `${shortDay(start)} to ${shortDay(end)}`;
}

type Span = DayRange & { runsOn?: true; kind?: string };

/**
 * Several spans in as few words as they take, a month said once until it
 * changes: "Oct 9", "11", "13 to 15", "Nov 1". Read against the first day
 * drawn (`from`), a span that starts there is "to" its end, and one that runs
 * past the last day never says it ends: "from" its start, or for a Doula on
 * call the whole way, "past" the last day.
 */
export function spanList(spans: readonly Span[], from?: string): string[] {
	let month = '';
	const say = (day: string) => {
		const [own, date] = shortDay(day).split(' ') as [string, string];
		const words = own === month ? date : `${own} ${date}`;
		month = own;
		return words;
	};
	return spans.map(({ start, end, runsOn, kind }) => {
		if (runsOn) return start === from && kind === 'doula' ? `past ${say(end)}` : `from ${say(start)}`;
		if (start === end) return say(start);
		if (start === from) return `to ${say(end)}`;
		return `${say(start)} to ${say(end)}`;
	});
}

/**
The days of one segment as the bar writes them.
*/
export const segmentDates = (segment: BarSegment, from: string): string => spanList([segment], from)[0]!;

export interface WordsOptions {
	isSolo: boolean;
	/**
	The first day drawn.
	*/
	from: string;
}

/**
What a segment may have written on it, longest first. Where there are several Doulas, a name is never left out to make room for the days.
*/
export function segmentLabels(segment: BarSegment, segments: readonly BarSegment[], options: WordsOptions & { verb?: string }): string[] {
	const dates = segmentDates(segment, options.from);
	if (isHole(segment)) {
		const isAway = options.isSolo && segment.kind === 'away';
		const short = `${isAway ? 'Away' : 'Nobody'} ${dates}`;
		if (options.verb) return [`${options.verb}, ${dates}`, short, dates];
		return isAway ? [short, dates] : [`Nobody on call ${dates}`, short, dates];
	}
	if (options.isSolo) return [`On call ${dates}`, dates];
	const names = stretchNames(segment, segments);
	return [...names.map((name) => `${name}, ${dates}`), ...names];
}

/**
The days of a segment for a person who cannot see the drawing.
*/
export const saidDates = (segment: BarSegment, from: string): string => (segment.runsOn ? segmentDates(segment, from) : spanWords(segment.start, segment.end));

/**
What a segment draws, in full, for a person who cannot see it.
*/
export function segmentWords(segment: BarSegment, options: WordsOptions): string {
	const days = saidDates(segment, options.from);
	if (segment.kind === 'nobody') return `Nobody on call, ${days}`;
	if (segment.kind === 'away') return options.isSolo ? `Away, no backup, ${days}` : `Nobody on call, ${days}`;
	const covering = segment.coveringFor ? ', covering' : '';
	if (options.isSolo) return `On call${covering}, ${days}`;
	return `${segment.holders.map((holder) => holder.name).join(' and ')} on call${covering}, ${days}`;
}
