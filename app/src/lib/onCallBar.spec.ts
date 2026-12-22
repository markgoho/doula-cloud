import { defined } from '#testing/defined.js';
import { describe, expect, it } from 'vitest';
import { axisLabels, barSegments, dayShare, isHole, segmentSpan, segmentWords, shortNameAmong, spanWords, stretchKeys, stretchNames, type BarSource, type DoulaSegment } from './onCallBar.js';

const zone = 'America/New_York';
const options = { today: '2026-12-15', to: '2027-01-18', timeZone: zone };
const words = { isSolo: false, to: '2027-01-18' };

const maya = { staffId: 'maya', name: 'Maya Okonkwo', from: '2026-12-15', to: '2027-02-01' };
const base: BarSource = { window: { start: '2026-12-01', end: '2027-02-01' }, doulas: [maya], gaps: [] };

const covered = (id: string, day: string, next: string, coveringStaffId: string, coveringStaffName: string) => ({
	id,
	staffId: 'maya',
	startsAt: `${day}T05:00:00Z`,
	endsAt: `${next}T05:00:00Z`,
	coveringStaffId,
	coveringStaffName
});

describe('barSegments', () => {
	it('is one segment for one Doula on call the whole way', () => {
		const segments = barSegments(base, options);
		expect(segments).toHaveLength(1);
		expect(segments[0]).toMatchObject({ kind: 'doula', start: '2026-12-15', end: '2027-01-18', holders: [{ staffId: 'maya', name: 'Maya Okonkwo' }], hueId: 'maya' });
	});

	it('colors by the Client when one is given', () => {
		expect(barSegments(base, { ...options, clientHueId: 'casey' })[0]?.hueId).toBe('casey');
	});

	it('splits where one Doula hands to another', () => {
		const segments = barSegments(
			{
				...base,
				doulas: [
					{ staffId: 'priya', name: 'Priya Raman', from: '2026-12-15', to: '2026-12-31' },
					{ staffId: 'bethany', name: 'Bethany Kroll', from: '2027-01-01', to: '2027-02-01' }
				]
			},
			options
		);
		expect(segments.map((segment) => [segment.holders[0]?.name, segment.start, segment.end])).toEqual([
			['Priya Raman', '2026-12-15', '2026-12-31'],
			['Bethany Kroll', '2027-01-01', '2027-01-18']
		]);
	});

	it('draws days nobody holds as a nobody segment', () => {
		const segments = barSegments({ ...base, doulas: [{ ...maya, to: '2026-12-23' }] }, options);
		expect(segments.map((segment) => [segment.kind, segment.start, segment.end])).toEqual([
			['doula', '2026-12-15', '2026-12-23'],
			['nobody', '2026-12-24', '2027-01-18']
		]);
		expect(segments.map((segment) => isHole(segment))).toEqual([false, true]);
	});

	it('draws a time away with no cover as an away segment naming its gap, and returns to the Doula after', () => {
		const segments = barSegments(
			{ ...base, gaps: [{ id: 'g1', staffId: 'maya', startsAt: '2027-01-10T05:00:00Z', endsAt: '2027-01-12T05:00:00Z' }] },
			options
		);
		expect(segments.map((segment) => [segment.kind, segment.start, segment.end, segment.gapIds])).toEqual([
			['doula', '2026-12-15', '2027-01-09', []],
			['away', '2027-01-10', '2027-01-11', ['g1']],
			['doula', '2027-01-12', '2027-01-18', []]
		]);
	});

	it('shows the Doula who covers a time away in her place', () => {
		const segments = barSegments(
			{
				...base,
				gaps: [
					{
						id: 'g1',
						staffId: 'maya',
						startsAt: '2027-01-10T05:00:00Z',
						endsAt: '2027-01-11T05:00:00Z',
						coveringStaffId: 'joss',
						coveringStaffName: 'Joss Adeyemi'
					}
				]
			},
			options
		);
		expect(segments[1]).toMatchObject({ kind: 'doula', holders: [{ staffId: 'joss', name: 'Joss Adeyemi' }], coveringFor: 'maya', start: '2027-01-10', end: '2027-01-10' });
	});

	it('keeps a cover whose name did not arrive as a segment with no name', () => {
		const segments = barSegments(
			{
				...base,
				gaps: [{ id: 'g1', staffId: 'maya', startsAt: '2027-01-10T05:00:00Z', endsAt: '2027-01-11T05:00:00Z', coveringStaffId: 'joss' }]
			},
			options
		);
		expect(segments[1]).toMatchObject({ kind: 'doula', holders: [{ staffId: 'joss', name: '' }], coveringFor: 'maya' });
	});

	it('keeps two Doulas on the same days as one segment', () => {
		const segments = barSegments({ ...base, doulas: [maya, { ...maya, staffId: 'rowan', name: 'Rowan Petrosyan' }] }, options);
		expect(segments).toHaveLength(1);
		expect(segments[0]?.holders.map((holder) => holder.name)).toEqual(['Maya Okonkwo', 'Rowan Petrosyan']);
		expect(segments[0]?.coveringFor).toBeUndefined();
	});

	it('draws nothing outside the days the birth is on call', () => {
		const segments = barSegments(
			{ window: { start: '2026-12-20', end: '2026-12-25' }, doulas: [{ ...maya, from: '2026-12-20', to: '2026-12-25' }], gaps: [] },
			options
		);
		expect(segments.map((segment) => [segment.start, segment.end])).toEqual([['2026-12-20', '2026-12-25']]);
	});

	it('begins at a given first day and reads a gap that ends on midnight as ending the day before', () => {
		const segments = barSegments(
			{ ...base, gaps: [{ id: 'g', staffId: 'maya', startsAt: '2026-12-20T05:00:00Z', endsAt: '2026-12-21T05:00:00Z' }] },
			{ ...options, from: '2026-12-18' }
		);
		expect(segments.map((segment) => [segment.kind, segment.start, segment.end])).toEqual([
			['doula', '2026-12-18', '2026-12-19'],
			['away', '2026-12-20', '2026-12-20'],
			['doula', '2026-12-21', '2027-01-18']
		]);
	});

	it('makes a gap that starts and ends in one instant a day', () => {
		const segments = barSegments(
			{ ...base, gaps: [{ id: 'g', staffId: 'maya', startsAt: '2026-12-20T05:00:00Z', endsAt: '2026-12-20T05:00:00Z' }] },
			options
		);
		expect(segments.some((segment) => segment.kind === 'away')).toBe(true);
	});
});

describe('where a segment sits', () => {
	it('is a share of the axis', () => {
		expect(dayShare('2026-12-22', '2026-12-15', '2027-01-18')).toBeCloseTo(7 / 35);
		expect(segmentSpan({ start: '2026-12-22', end: '2026-12-28' }, '2026-12-15', '2027-01-18')).toEqual({
			left: (7 / 35) * 100,
			width: (7 / 35) * 100
		});
	});

	it('labels every week from the first day, with Today for today', () => {
		const labels = axisLabels('2026-12-15', '2027-01-18', '2026-12-15');
		expect(labels.map((label) => label.label)).toEqual(['Today', 'Dec 22', 'Dec 29', 'Jan 5', 'Jan 12']);
		expect(labels[1]?.left).toBeCloseTo(20);
	});

	it('labels every second week past five weeks, and every fourth past ten', () => {
		expect(axisLabels('2026-12-15', '2027-02-10', '2026-12-15').map((label) => label.label)).toEqual(['Today', 'Dec 29', 'Jan 12', 'Jan 26', 'Feb 9']);
		expect(axisLabels('2026-12-15', '2027-03-15', '2026-12-15').map((label) => label.label)).toEqual(['Today', 'Jan 12', 'Feb 9', 'Mar 9']);
	});
});

describe('the words of a segment', () => {
	it('says a day, or two', () => {
		expect(spanWords('2026-12-24', '2026-12-24')).toBe('Dec 24');
		expect(spanWords('2026-12-24', '2026-12-30')).toBe('Dec 24 to Dec 30');
	});

	it('names a Doula by first name on the drawing and in full in the text', () => {
		const segment = defined(barSegments(base, options)[0]);
		expect(segmentWords(segment, words)).toEqual({
			label: 'Maya',
			text: 'Maya Okonkwo on call, Dec 15 to Jan 18'
		});
	});

	it('says On call to a day for one Doula, with no end where it runs to the edge', () => {
		const [open, closed] = [
			defined(barSegments(base, options)[0]),
			defined(barSegments({ ...base, doulas: [{ ...maya, to: '2026-12-30' }] }, options)[0])
		];
		expect(segmentWords(open, { ...words, isSolo: true }).label).toBe('On call');
		expect(segmentWords(closed, { ...words, isSolo: true })).toEqual({
			label: 'On call to Dec 30',
			text: 'On call, Dec 15 to Dec 30'
		});
	});

	it('says who covers', () => {
		const cover = defined(barSegments(
			{
				...base,
				gaps: [
					{ id: 'g', staffId: 'maya', startsAt: '2027-01-10T05:00:00Z', endsAt: '2027-01-11T05:00:00Z', coveringStaffId: 'joss', coveringStaffName: 'Joss Adeyemi' }
				]
			},
			options
		)[1]);
		expect(segmentWords(cover, words).text).toBe('Joss Adeyemi on call, covering, Jan 10');
		expect(segmentWords(cover, { ...words, isSolo: true }).text).toBe('On call, covering, Jan 10');
	});

	it('calls a hole Nobody, and a Doula away with no backup Away when she is the only one', () => {
		const away = defined(barSegments(
			{ ...base, gaps: [{ id: 'g', staffId: 'maya', startsAt: '2027-01-10T05:00:00Z', endsAt: '2027-01-11T05:00:00Z' }] },
			options
		)[1]);
		expect(segmentWords(away, { ...words, isSolo: true })).toEqual({ label: 'Away', text: 'Away, no backup, Jan 10' });
		expect(segmentWords(away, words)).toEqual({ label: 'Nobody', text: 'Nobody on call, Jan 10' });
		const nobody = defined(barSegments({ ...base, doulas: [{ ...maya, to: '2026-12-23' }] }, options)[1]);
		expect(segmentWords(nobody, words)).toEqual({ label: 'Nobody', text: 'Nobody on call, Dec 24 to Jan 18' });
	});
});

describe('naming a stretch', () => {
	it.each([
		['Maya Okonkwo', ['Maya Okonkwo', 'Priya Raman'], 'Maya'],
		['Maya Okonkwo', ['Maya Okonkwo', 'Maya Bell'], 'Maya O.'],
		['Maya Okonkwo', ['Maya Okonkwo', 'Maya Ortega'], 'Maya Okonkwo']
	])('shortens %s among %j to %s', (name, names, short) => {
		expect(shortNameAmong(name, names)).toBe(short);
	});

	it('names everybody who shares a stretch', () => {
		const segments = barSegments({ ...base, doulas: [maya, { ...maya, staffId: 'rowan', name: 'Rowan Petrosyan' }] }, options);
		expect(stretchNames(segments[0] as DoulaSegment, segments)).toEqual(['Maya Okonkwo and Rowan Petrosyan', 'Maya and Rowan']);
	});

	it('gives a line to each Doula with an unnamed stretch, with every day held and never the days nobody holds', () => {
		const segments = barSegments(
			{
				...base,
				gaps: [
					covered('g1', '2026-12-18', '2026-12-19', 'joss', 'Joss Adeyemi'),
					covered('g2', '2026-12-22', '2026-12-23', 'priya', 'Priya Raman'),
					covered('g3', '2026-12-28', '2027-01-05', 'joss', 'Joss Adeyemi'),
					{ id: 'g4', staffId: 'maya', startsAt: '2027-01-10T05:00:00Z', endsAt: '2027-01-11T05:00:00Z' }
				]
			},
			options
		);
		expect(stretchKeys(segments, (segment) => segment.start !== segment.end)).toEqual([
			{ id: 'joss', hueId: 'joss', name: 'Joss Adeyemi', days: ['Dec 18', 'Dec 28 to Jan 4'], isMost: false },
			{ id: 'priya', hueId: 'priya', name: 'Priya Raman', days: ['Dec 22'], isMost: false }
		]);
	});

	it('marks the Doula who holds the most of the bar', () => {
		const segments = barSegments({ ...base, gaps: [covered('g1', '2026-12-18', '2026-12-19', 'joss', 'Joss Adeyemi')] }, options);
		expect(stretchKeys(segments, () => false).map((key) => [key.name, key.isMost])).toEqual([
			['Maya Okonkwo', true],
			['Joss Adeyemi', false]
		]);
	});

	it('gives no line when every stretch is named', () => {
		expect(stretchKeys(barSegments(base, options), () => true)).toEqual([]);
	});
});
