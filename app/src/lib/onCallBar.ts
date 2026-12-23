import { addDays } from '#lib/dayRange.js';
import { soleOf, type NonEmpty } from '#lib/nonEmpty.js';
import { dayIn } from '#lib/zonedTime.js';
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
	timeZone: string;
	clientHueId?: string;
}

/**
A day as "Dec 30": the bar spans weeks, so the year never says anything.
*/
export function shortDay(day: string): string {
	return new Date(Date.parse(day) + 12 * 3_600_000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); // dates:ignore: an axis day with no year, which no dates.ts formatter prints
}

const dayKey = (staffIds: string[]) => staffIds.toSorted((a, b) => a.localeCompare(b)).join(',');

export function gapDays(gap: BarGap, timeZone: string): DayRange {
	const start = dayIn(new Date(gap.startsAt), timeZone);
	const lastInstant = new Date(new Date(gap.endsAt).getTime() - 1);
	const end = dayIn(lastInstant, timeZone);
	return { start, end: end.localeCompare(start) < 0 ? start : end };
}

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

export function barSegments(source: BarSource, options: BarOptions): BarSegment[] {
	const first = options.from ?? options.today;
	const gaps = source.gaps.map((gap) => ({ gap, days: gapDays(gap, options.timeZone) }));
	const segments: BarSegment[] = [];
	let open: { segment: BarSegment; key: string } | undefined;
	for (let day = first; day <= options.to; day = addDays(day, 1)) {
		if (day < source.window.start || day > source.window.end) {
			open = undefined;
		} else {
			const { holders, awayGapIds, coveringFor } = holdersOn(day, source.doulas, gaps);
			const staffIds = holders.keys().toArray();
			const [firstHolder, ...otherHolders] = holders.entries().map(([staffId, name]) => ({ staffId, name }));
			const holeKind = awayGapIds.length > 0 ? 'away' : 'nobody';
			const key = `${firstHolder ? 'doula' : holeKind}:${dayKey(staffIds)}:${dayKey(awayGapIds)}`;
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
				const segment: BarSegment = firstHolder
					? { ...shared, kind: 'doula', holders: [firstHolder, ...otherHolders], hueId: options.clientHueId ?? firstHolder.staffId }
					: { ...shared, kind: holeKind, holders: [] };
				segments.push(segment);
				open = { segment, key };
			}
		}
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
const LEAST_KEPT = 1 / 3;

const sumOf = (widths: readonly number[]) => widths.reduce((all, width) => all + width, 0);

function wantedByDay(segments: readonly BarSegment[], from: string, total: number): number[] {
	const wanted = Array.from({ length: total }, () => 0);
	for (const segment of segments) {
		const start = offsetOf(from, segment.start);
		const days = offsetOf(segment.start, segment.end) + 1;
		const each = (isHole(segment) ? HIT_TARGET : SHORTEST_STRETCH) / days;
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
Where each day is drawn on a lane this many pixels wide, in percent of it. The days of a short gap or stretch are widened until it can be pressed or seen, and the other days share what is left: so the dates over a bar, and every bar under them, take one scale.
*/
export function barScale(segments: readonly BarSegment[], from: string, to: string, lane: number): BarScale {
	const total = offsetOf(from, to) + 1;
	const widths = lane === 0 ? Array.from({ length: total }, () => 1) : dayWidths(wantedByDay(segments, from, total), lane);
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
A label for every week from the first day, "Today" for today itself; every second or fourth week once the range is long, and none that would touch the one before it.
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
			labels.push({ day, label: day === today ? 'Today' : shortDay(day), left });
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
One line for each Doula, or Doulas sharing, with a stretch the bar has no room to name: the whole name and every day held on this bar.
*/
export function stretchKeys(segments: readonly BarSegment[], isNamed: (segment: DoulaSegment) => boolean): StretchKey[] {
	const stretches = segments.filter((each) => isStretch(each));
	const unnamed = new Set(stretches.filter((each) => !isNamed(each)).map((each) => stretchKeyId(each)));
	const held = Map.groupBy(stretches, (each) => stretchKeyId(each));
	const daysIn = (each: readonly BarSegment[]) => each.reduce((sum, { start, end }) => sum + offsetOf(start, end) + 1, 0);
	const most = held.entries().toArray().toSorted(([, a], [, b]) => daysIn(b) - daysIn(a))[0]?.[0];
	return unnamed
		.values()
		.map((id) => {
			const own = held.get(id)!;
			return {
				id,
				hueId: own[0]!.hueId,
				name: own[0]!.holders.map((holder) => holder.name).join(' and '),
				days: spanList(own),
				isMost: id === most
			};
		})
		.toArray();
}

export interface SegmentWords {
	/**
	What the drawing writes on the segment, or nothing where it has no room for it.
	*/
	label: string;
	/**
	The same fact in full, for a person who cannot see the drawing.
	*/
	text: string;
}

export interface WordsOptions {
	isSolo: boolean;
	to: string;
}

export function spanWords(start: string, end: string): string {
	return start === end ? shortDay(start) : `${shortDay(start)} to ${shortDay(end)}`;
}

/**
Several spans in as few words as they take, a month said once until it changes: "Oct 9", "11", "13 to 15", "Nov 1".
*/
export function spanList(spans: readonly DayRange[]): string[] {
	let month = '';
	const say = (day: string) => {
		const [own, date] = shortDay(day).split(' ') as [string, string];
		const words = own === month ? date : `${own} ${date}`;
		month = own;
		return words;
	};
	return spans.map(({ start, end }) => {
		const first = say(start);
		return start === end ? first : `${first} to ${say(end)}`;
	});
}

export function segmentWords(segment: BarSegment, options: WordsOptions): SegmentWords {
	const days = spanWords(segment.start, segment.end);
	if (segment.kind === 'nobody') return { label: 'Nobody', text: `Nobody on call, ${days}` };
	if (segment.kind === 'away') {
		return options.isSolo
			? { label: 'Away', text: `Away, no backup, ${days}` }
			: { label: 'Nobody', text: `Nobody on call, ${days}` };
	}
	const who = segment.holders.map((holder) => holder.name).join(' and ');
	const covering = segment.coveringFor ? ', covering' : '';
	if (options.isSolo) {
		const ends = segment.end < options.to ? ` to ${shortDay(segment.end)}` : '';
		return { label: `On call${ends}`, text: `On call${covering}, ${days}` };
	}
	return { label: firstName(segment.holders[0].name), text: `${who} on call${covering}, ${days}` };
}
