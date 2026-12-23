import { describe, expect, it } from 'vitest';
import type { CoverageGap, Roster, RosterWindow } from './onCall.js';
import { doulaLanes, tonightOf } from './onCallTimeline.js';

const EASTERN = 'America/New_York';
const TODAY = '2026-12-17';

function windowRow(overrides: Partial<RosterWindow> = {}): RosterWindow {
	return {
		engagementId: 'eng-1',
		clientName: 'Millie Boyd',
		dueDate: '2027-01-05',
		noDoula: false,
		window: { start: '2026-12-01', end: '2027-01-19' },
		onCall: [{ staffId: 'priya', name: 'Priya Raman', days: [{ start: '2026-12-01', end: '2027-01-19' }], narrowed: false }],
		gaps: [],
		unstaffedDays: [],
		uncovered: false,
		...overrides
	};
}

function roster(windows: RosterWindow[]): Roster {
	return {
		from: TODAY,
		to: '2027-01-15',
		today: TODAY,
		rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 },
		windows,
		noWindow: [],
		doulas: []
	};
}

const away = (staffId: string, staffName: string, startsAt: string, endsAt: string, covering?: { id: string; name: string }): CoverageGap => ({
	id: `gap-${staffId}-${startsAt}`,
	engagementId: 'eng-1',
	staffId,
	staffName,
	startsAt,
	endsAt,
	coveringStaffId: covering?.id,
	coveringStaffName: covering?.name
});

const held = (staffId: string, name: string, engagementId: string) =>
	windowRow({ engagementId, tonight: { holders: [{ staffId, name }], isNobody: false } });

describe('who is on call tonight', () => {
	it('gives one card to each person with every birth she holds, and each birth nobody holds', () => {
		const result = tonightOf(
			roster([
				windowRow({ tonight: { holders: [{ staffId: 'rowan', name: 'Rowan Petrosyan' }], isNobody: false } }),
				windowRow({ engagementId: 'eng-2', clientName: 'Quinn Estrada', tonight: { holders: [{ staffId: 'rowan', name: 'Rowan Petrosyan' }], isNobody: false } }),
				windowRow({ engagementId: 'eng-3', clientName: 'Tamsin Reyes', tonight: { holders: [], isNobody: true } }),
				windowRow({ engagementId: 'eng-4', clientName: 'Tessa Moreau' })
			])
		);

		expect(result.holders).toEqual([
			{
				staffId: 'rowan',
				name: 'Rowan Petrosyan',
				births: [
					{ engagementId: 'eng-1', clientName: 'Millie Boyd' },
					{ engagementId: 'eng-2', clientName: 'Quinn Estrada' }
				]
			}
		]);
		expect(result.nobody.map((row) => row.clientName)).toEqual(['Tamsin Reyes']);
	});

	it('orders the people by name, and has nothing for no roster', () => {
		const result = tonightOf(roster([held('z', 'Zed Last', 'eng-1'), held('a', 'Ana First', 'eng-2')]));

		expect(result.holders.map((holder) => holder.name)).toEqual(['Ana First', 'Zed Last']);
		expect(tonightOf(undefined)).toEqual({ holders: [], nobody: [] });
	});
});

describe('each Doula over the days', () => {
	it('draws a Doula’s births from the same segments as each birth’s bar, so a covering Doula holds the birth too', () => {
		const gap = away('priya', 'Priya Raman', '2026-12-20T05:00:00Z', '2026-12-22T05:00:00Z', { id: 'bethany', name: 'Bethany Kroll' });
		const lanes = doulaLanes(
			roster([windowRow({ gaps: [gap] })]),
			EASTERN,
			TODAY
		);

		const byName = Object.fromEntries(lanes.map((lane) => [lane.name, lane.items.map((item) => item.text)]));
		expect(byName['Bethany Kroll']).toEqual(['Millie Boyd, Dec 20 to Dec 21']);
		expect(byName['Priya Raman']).toEqual([
			'Millie Boyd, Dec 17 to Dec 19',
			'Away, Dec 20 to Dec 21',
			'Millie Boyd, Dec 22 to Jan 15'
		]);
	});

	it('puts two births held at once in two lanes, and one after the other in one', () => {
		const lanes = doulaLanes(
			roster([
				windowRow(),
				windowRow({ engagementId: 'eng-2', clientName: 'Casey Estrada', window: { start: '2026-12-01', end: '2026-12-25' }, onCall: [{ staffId: 'priya', name: 'Priya Raman', days: [{ start: '2026-12-01', end: '2026-12-25' }], narrowed: false }] }),
				windowRow({ engagementId: 'eng-3', clientName: 'Tessa Moreau', window: { start: '2026-12-26', end: '2027-01-30' }, onCall: [{ staffId: 'priya', name: 'Priya Raman', days: [{ start: '2026-12-26', end: '2027-01-30' }], narrowed: false }] })
			]),
			EASTERN,
			TODAY
		);

		const priya = lanes.find((lane) => lane.staffId === 'priya')!;
		expect(priya.laneCount).toBe(2);
		expect(priya.items.map((item) => [item.label, item.lane])).toEqual([
			['Casey Estrada', 0],
			['Millie Boyd', 1],
			['Tessa Moreau', 0]
		]);
	});

	it('keeps every night of one birth in one lane beside another birth', () => {
		const nights = ['2026-12-18', '2026-12-20', '2026-12-22'].map((day) => ({ start: day, end: day }));
		const lanes = doulaLanes(
			roster([
				windowRow({ onCall: [{ staffId: 'priya', name: 'Priya Raman', days: nights, narrowed: true }] }),
				windowRow({ engagementId: 'eng-2', clientName: 'Casey Estrada', onCall: [{ staffId: 'priya', name: 'Priya Raman', days: [{ start: '2026-12-17', end: '2026-12-19' }], narrowed: true }] })
			]),
			EASTERN,
			TODAY
		);

		const priya = lanes.find((lane) => lane.staffId === 'priya')!;
		expect(priya.laneCount).toBe(2);
		expect(priya.items.map((item) => [item.text, item.lane])).toEqual([
			['Casey Estrada, Dec 17 to Dec 19', 0],
			['Millie Boyd, Dec 18', 1],
			['Millie Boyd, Dec 20', 1],
			['Millie Boyd, Dec 22', 1]
		]);
	});

	it('draws time away once for the same days on two births, clipped to the days shown', () => {
		const gap = away('priya', 'Priya Raman', '2026-12-10T05:00:00Z', '2026-12-18T05:00:00Z');
		const lanes = doulaLanes(roster([windowRow({ gaps: [gap] }), windowRow({ engagementId: 'eng-2', gaps: [{ ...gap, id: 'gap-2' }] })]), EASTERN, TODAY);

		const items = lanes.find((lane) => lane.staffId === 'priya')!.items.filter((item) => item.kind === 'away');
		const span = items.map((item) => [item.start, item.end]);
		expect(span).toEqual([['2026-12-17', '2026-12-17']]);
	});

	it('leaves out time away that falls wholly outside the days shown', () => {
		const gap = away('priya', 'Priya Raman', '2026-11-01T05:00:00Z', '2026-11-03T05:00:00Z');

		const lanes = doulaLanes(roster([windowRow({ gaps: [gap] })]), EASTERN, TODAY);

		expect(lanes[0]?.items.every((item) => item.kind === 'birth')).toBe(true);
	});

	it('has no row for a Doula with nothing in the days', () => {
		expect(doulaLanes(roster([]), EASTERN, TODAY)).toEqual([]);
	});
});
