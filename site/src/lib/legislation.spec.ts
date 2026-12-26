import { describe, expect, it } from 'vitest';
import { fixtureSnapshot, trackedBill } from '../routes/doula-legislation/fixture.js';
import {
	chamberVersion,
	hubPage,
	jurisdictionName,
	jurisdictionPage,
	jurisdictionPath,
	billPage,
	billSlug,
	groupBills,
	jurisdictions,
	plainTitle,
	legislationPages,
	legislatureOf,
	isAboutDoulas,
	noteKey,
	quietJurisdictions,
	STAGE_STEPS,
	stageStep,
	recentActions,
	snapshotOf,
	withUtm,
	type TrackedBill
} from './legislation.js';
import { LEGISLATION_NOTES } from './legislationNotes.js';

describe('places (#3242)', () => {
	it('names and paths Congress, a state, DC and an unknown code', () => {
		expect(jurisdictionName('US')).toBe('Congress');
		expect(jurisdictionPath('US')).toBe('/doula-legislation/federal');
		expect(jurisdictionPath('NY')).toBe('/doula-legislation/new-york');
		expect(jurisdictionPath('VI')).toBe('/doula-legislation/u-s-virgin-islands');
		expect(jurisdictionName('ZZ')).toBe('ZZ');
		expect(legislatureOf('US')).toBe('Congress');
		expect(legislatureOf('DC')).toBe('the DC Council');
		expect(legislatureOf('NY')).toBe('the New York legislature');
	});
});

describe('withUtm', () => {
	it("adds the referral tag and keeps the link's own query", () => {
		expect(withUtm('https://mgaleg.maryland.gov/x?ys=2019rs')).toBe(
			'https://mgaleg.maryland.gov/x?ys=2019rs&utm_source=doula.cloud&utm_medium=referral'
		);
	});
});

describe('isAboutDoulas', () => {
	it('reads the title and the summary, not the text', () => {
		expect(isAboutDoulas({ title: 'Doula services', description: '' })).toBe(true);
		expect(isAboutDoulas({ title: 'Budget', description: 'Covers doulas and midwives' })).toBe(true);
		expect(isAboutDoulas({ title: 'Budget', description: 'Appropriations' })).toBe(false);
	});
});

describe('jurisdictions', () => {
	it('puts Congress first, applies notes, drops an excluded bill, and links the official page', () => {
		const list = jurisdictions(fixtureSnapshot.bills, {
			'NY S8622 2025': { note: 'A note.' },
			'NY S100 2025': { exclude: 'A budget.' }
		});
		expect(list.map((place) => place.code)).toEqual(['US', 'NY']);
		const ny = list.at(1);
		expect(ny?.bills.map((bill) => bill.number)).toEqual(['S8622', 'S7780A']);
		expect(ny?.bills.at(0)).toMatchObject({
			note: 'A note.',
			href: 'https://www.nysenate.gov/legislation/bills/2025/S8622?utm_source=doula.cloud&utm_medium=referral'
		});
		expect(ny?.bills.at(1)?.href).toBe('https://legiscan.com/NY/bill/S7780/2025?utm_source=doula.cloud&utm_medium=referral');
		expect(ny?.bills.at(1)?.note).toBeUndefined();
		expect(ny?.aboutDoulas).toBe(2);
	});

	it("lists software's summary when there is no note, and never alongside one", () => {
		const ny = jurisdictions(
			[
				trackedBill({ id: 1, summary: { text: 'Would pay for doula care.' } }),
				trackedBill({ id: 2, summary: { text: 'Unused.' } }),
				// eslint-disable-next-line unicorn/no-null -- the snapshot writes null for a text with nothing to say
				trackedBill({ id: 3, summary: { text: null } })
			],
			{ 'NY S2 2025': { note: 'Ours.' } }
		).at(0);
		expect(ny?.bills.map((bill) => [bill.note, bill.summary])).toEqual([
			[undefined, 'Would pay for doula care.'],
			['Ours.', undefined],
			[undefined, undefined]
		]);
		expect(ny?.bills.at(0)).not.toHaveProperty('summary.text');
	});

	it('sorts states by name', () => {
		const list = jurisdictions([trackedBill({ id: 1, jurisdiction: 'WA' }), trackedBill({ id: 2, jurisdiction: 'AL' })], {});
		expect(list.map((place) => place.name)).toEqual(['Alabama', 'Washington']);
	});
});

const special = (title: string) => ({ title, yearStart: 2026, yearEnd: 2026, adjourned: true, special: true });
const numbers = (list: { number: string }[]) => list.map((bill) => bill.number);

describe('billSlug', () => {
	it("is the number in lowercase and the session's first year", () => {
		expect(billSlug(trackedBill({ id: 1, number: 'S8622' }))).toBe('s8622-2025');
		expect(billSlug(trackedBill({ id: 1, number: 'PR25-0228' }))).toBe('pr25-0228-2025');
		expect(billSlug(trackedBill({ id: 1, number: 'H.R. 5' }))).toBe('h-r-5-2025');
	});

	it('adds the ordinal of a special session, so a number filed there too has its own address', () => {
		const fifth = billSlug(trackedBill({ id: 1, number: 'S2500', session: special('2026 5th Special Session') }));
		const unnumbered = billSlug(trackedBill({ id: 1, number: 'S2500', session: special('2026 Special Session') }));
		expect(fifth).toBe('s2500-2026-special-5');
		expect(unnumbered).toBe('s2500-2026-special');
	});
});

describe('plainTitle', () => {
	it("drops the legislature's closing punctuation", () => {
		expect(plainTitle('Budget Bill.')).toBe('Budget Bill');
		expect(plainTitle('Doulas; a study;')).toBe('Doulas; a study');
	});
});

describe('a listed bill', () => {
	it('has its address and its history newest first', () => {
		const ny = jurisdictions(fixtureSnapshot.bills.filter((bill) => bill.jurisdiction === 'NY'), {}).at(0);
		expect(ny?.bills.at(0)).toMatchObject({ slug: 's8622-2025', path: '/doula-legislation/new-york/s8622-2025', historyCount: 2 });
		expect(ny?.bills.at(0)?.history.map((step) => step.action)).toEqual(['DELIVERED TO GOVERNOR', 'PASSED ASSEMBLY']);
	});

	it('has an empty history when the snapshot is older than the one that kept it', () => {
		const older = Object.fromEntries(
			Object.entries(trackedBill({ id: 1 })).filter(([key]) => !key.startsWith('history'))
		) as TrackedBill;
		const ny = jurisdictions([older], {}).at(0);
		expect(ny?.bills.at(0)).toMatchObject({ history: [], historyCount: 0 });
	});

	it('refuses two bills at one address in a place', () => {
		expect(() => jurisdictions([trackedBill({ id: 1, number: 'S1' }), trackedBill({ id: 2, number: 'S1' })], {})).toThrow(
			/New York has two bills at the address s1-2025/
		);
	});
});

describe('groupBills', () => {
	const closed = { title: '2023-2024 General Assembly', yearStart: 2023, yearEnd: 2024, adjourned: true, special: false };
	const place = jurisdictions(
		[
			trackedBill({ id: 1, number: 'S1', stage: 'introduced', stageDate: '2026-03-01' }),
			trackedBill({ id: 2, number: 'S2', stage: 'passed-both-chambers', stageDate: '2026-01-01' }),
			trackedBill({ id: 3, number: 'S3', stage: 'passed-one-chamber', stageDate: '2026-05-01' }),
			// eslint-disable-next-line unicorn/no-null -- the snapshot is JSON, and a bill with no stage date has null
			trackedBill({ id: 4, number: 'S4', stage: 'introduced', stageDate: null }),
			trackedBill({ id: 5, number: 'S5', stage: 'prefiled', stageDate: '2026-12-01' }),
			trackedBill({ id: 6, number: 'S6', stage: 'introduced', stageDate: '2026-09-01' }),
			trackedBill({ id: 7, number: 'S7', stage: 'law', stageDate: '2026-04-01' }),
			trackedBill({ id: 8, number: 'S8', stage: 'law', stageDate: '2026-04-01', session: closed }),
			trackedBill({ id: 9, number: 'S9', stage: 'law', stageDate: '2026-04-01' }),
			trackedBill({ id: 10, number: 'R10', stage: 'adopted', final: true }),
			trackedBill({ id: 11, number: 'S11', stage: 'failed', final: true, stageDate: '2026-06-01' }),
			trackedBill({ id: 12, number: 'S12', stage: 'vetoed', final: true, stageDate: '2026-07-01' }),
			trackedBill({ id: 13, number: 'S13', stage: 'introduced', session: closed, final: true }),
			trackedBill({ id: 14, number: 'S14', stage: 'passed-one-chamber', final: true }),
			trackedBill({ id: 15, number: 'S15', title: 'Budget', description: '', stage: 'introduced', stageDate: '2026-02-01' }),
			trackedBill({ id: 16, number: 'S16', title: 'Budget', description: '', stage: 'law', stageDate: '2026-02-01' })
		],
		{}
	).at(0);
	const groups = groupBills(place?.bills ?? []);

	it('puts the open bills furthest along first, then by the newest stage date, undated last', () => {
		expect(numbers(groups.open)).toEqual(['S2', 'S3', 'S6', 'S1', 'S4', 'S5']);
	});

	it('keeps a law and an adopted resolution in their groups after the session closes, newest session first', () => {
		expect(numbers(groups.law)).toEqual(['S7', 'S9', 'S8']);
		expect(numbers(groups.adopted)).toEqual(['R10']);
	});

	it('ends what failed, was vetoed, or was left at a stage in a session that is archived', () => {
		expect(numbers(groups.ended)).toEqual(['S12', 'S14', 'S13', 'S11']);
	});

	it('keeps the bills that only mention doulas apart, whatever their stage', () => {
		expect(numbers(groups.mentions)).toEqual(['S15', 'S16']);
	});

	it('breaks a tie on the same number by bill id', () => {
		const first = place?.bills.at(0);
		if (first === undefined) throw new Error('fixture bill missing');
		expect(groupBills([{ ...first, id: 99 }, first]).open.map((bill) => bill.id)).toEqual([first.id, 99]);
	});
});

describe('recentActions', () => {
	it('is the newest last actions of bills about doulas', () => {
		const list = jurisdictions(fixtureSnapshot.bills, {});
		expect(recentActions(list, 5).map((bill) => bill.number)).toEqual(['S8622', 'HB5']);
		expect(recentActions(list, 1)).toHaveLength(1);
	});

	it('breaks a tie on the same day by bill id', () => {
		const list = jurisdictions([trackedBill({ id: 9 }), trackedBill({ id: 3 })], {});
		expect(recentActions(list, 5).map((bill) => bill.id)).toEqual([3, 9]);
	});
});


describe('companion bills (#3315)', () => {
	const survivor = trackedBill({
		id: 5665,
		number: 'S5665B',
		lastAction: { date: '2026-06-04', action: 'PASSED' },
		companions: [{ kind: 'replaces', id: 7332, number: 'A7332' }]
	});
	const replaced = trackedBill({
		id: 7332,
		number: 'A7332',
		lastAction: { date: '2026-06-03', action: 'SUBSTITUTED BY S5665B' },
		companions: [{ kind: 'replaced-by', id: 5665, number: 'S5665B' }]
	});

	it('folds a replaced bill into its survivor, from either side, and keeps its own page', () => {
		const ny = jurisdictions([survivor, replaced], {}).at(0);
		const a = ny?.bills.find((bill) => bill.number === 'A7332');
		const s = ny?.bills.find((bill) => bill.number === 'S5665B');
		expect(a?.replacedBy).toBe(5665);
		expect(a?.path).toBe('/doula-legislation/new-york/a7332-2025');
		expect(s?.replaces).toEqual([{ number: 'A7332', path: a?.path, date: '2026-06-03' }]);
		expect(groupBills(ny?.bills ?? []).open.map((bill) => bill.number)).toEqual(['S5665B']);
		expect(legislationPages(ny ? [ny] : [], fixtureSnapshot).map((p) => p.path)).toContain(a?.path);
		const oneSided = jurisdictions([{ ...survivor, companions: undefined }, replaced], {}).at(0);
		expect(oneSided?.bills.find((bill) => bill.number === 'S5665B')?.replaces).toHaveLength(1);
	});

	it('leaves a replaced bill out of the latest actions', () => {
		expect(recentActions(jurisdictions([survivor, replaced], {}), 5).map((bill) => bill.number)).toEqual(['S5665B']);
	});

	it('counts a replacement once when both bills name each other', () => {
		const twoWay = { ...survivor, companions: [{ kind: 'replaces', id: 7332, number: 'A7332' } as const] };
		const ny = jurisdictions([twoWay, replaced], {}).at(0);
		expect(ny?.bills.find((bill) => bill.number === 'S5665B')?.replaces).toHaveLength(1);
	});

	it('ignores a link to a bill that is not tracked or was excluded', () => {
		const ny = jurisdictions([survivor, replaced], { [noteKey(replaced)]: { exclude: 'No.' } }).at(0);
		expect(ny?.bills).toHaveLength(1);
		expect(ny?.bills.at(0)?.replaces).toEqual([]);
		expect(jurisdictions([replaced], {})[0]?.bills.at(0)?.replacedBy).toBeUndefined();
	});

	it('shows live same-as companions as one entry, each with its own latest action', () => {
		const one = trackedBill({
			id: 1,
			number: 'S1',
			lastAction: { date: '2026-06-01', action: 'a' },
			companions: [{ kind: 'same-as', id: 2, number: 'A2' }]
		});
		const two = trackedBill({
			id: 2,
			number: 'A2',
			lastAction: { date: '2026-06-02', action: 'b' },
			companions: [{ kind: 'same-as', id: 1, number: 'S1' }]
		});
		const ny = jurisdictions([one, two], {}).at(0);
		expect(ny?.bills.find((bill) => bill.number === 'S1')?.sameAs.map((bill) => bill.number)).toEqual(['A2']);
		expect(groupBills(ny?.bills ?? []).open.map((bill) => bill.number)).toEqual(['S1']);
		expect(recentActions(jurisdictions([one, two], {}), 5).map((bill) => bill.number)).toEqual(['A2', 'S1']);
	});

	it('does not fold a same-as companion into a bill that is itself folded', () => {
		const first = trackedBill({ id: 1, number: 'S1', companions: [{ kind: 'replaced-by', id: 9, number: 'S9' }] });
		const second = trackedBill({ id: 2, number: 'A2', companions: [{ kind: 'same-as', id: 1, number: 'S1' }] });
		const third = trackedBill({ id: 9, number: 'S9' });
		const ny = jurisdictions([first, second, third], {}).at(0);
		expect(groupBills(ny?.bills ?? []).open.map((bill) => bill.number)).toEqual(['A2', 'S9']);
		const chain = trackedBill({ id: 3, number: 'A3', companions: [{ kind: 'same-as', id: 2, number: 'A2' }] });
		const folded = jurisdictions([trackedBill({ id: 1, number: 'S1' }), second, chain], {}).at(0);
		expect(groupBills(folded?.bills ?? []).open.map((bill) => bill.number)).toEqual(['A3', 'S1']);
	});

	const replacedBy = (id: number, by: number, date: string) =>
		trackedBill({
			id,
			number: `B${id}`,
			lastAction: { date, action: 'SUBSTITUTED' },
			companions: [{ kind: 'replaced-by', id: by, number: `B${by}` }]
		});

	it('puts every bill in a chain of replacements under the final survivor, oldest first', () => {
		const c = trackedBill({ id: 3, number: 'B3', lastAction: { date: '2026-06-09', action: 'PASSED' } });
		const ny = jurisdictions([c, replacedBy(1, 2, '2026-06-01'), replacedBy(2, 3, '2026-06-05')], {}).at(0);
		const bills = ny?.bills ?? [];
		expect(bills.find((bill) => bill.id === 1)?.replacedBy).toBe(3);
		expect(bills.find((bill) => bill.id === 2)?.replacedBy).toBe(3);
		expect(bills.find((bill) => bill.id === 2)?.replaces).toEqual([]);
		expect(bills.find((bill) => bill.id === 3)?.replaces.map((bill) => bill.number)).toEqual(['B1', 'B2']);
		expect(groupBills(bills).open.map((bill) => bill.number)).toEqual(['B3']);
		const paths = legislationPages(ny ? [ny] : [], fixtureSnapshot).map((p) => p.path);
		expect(paths).toContain(bills[0]?.path);
		expect(paths).toContain(bills[1]?.path);
	});

	it('breaks a loop of replacements at the bill with the latest last action', () => {
		const ny = jurisdictions([replacedBy(1, 2, '2026-06-01'), replacedBy(2, 1, '2026-06-05')], {}).at(0);
		const bills = ny?.bills ?? [];
		expect(bills.map((bill) => bill.replacedBy)).toEqual([2, undefined]);
		expect(bills[1]?.replaces.map((bill) => bill.number)).toEqual(['B1']);
		expect(groupBills(bills).open.map((bill) => bill.number)).toEqual(['B2']);
	});

	it('breaks a longer loop on a tie by the lowest id, and folds a tail into it', () => {
		const tail = replacedBy(9, 5, '2026-05-01');
		const loop = [replacedBy(5, 4, '2026-06-01'), replacedBy(4, 6, '2026-06-01'), replacedBy(6, 5, '2026-06-01')];
		const ny = jurisdictions([tail, ...loop], {}).at(0);
		const kept = ny?.bills.find((bill) => bill.replacedBy === undefined);
		expect(kept?.id).toBe(4);
		expect(kept?.replaces.map((bill) => bill.number).toSorted((a, b) => a.localeCompare(b))).toEqual(['B5', 'B6', 'B9']);
		expect(groupBills(ny?.bills ?? []).open.map((bill) => bill.id)).toEqual([4]);
	});

	it('orders replaced bills that share a day, or have no action, by their addresses', () => {
		// eslint-disable-next-line unicorn/no-null -- the snapshot is JSON, and a bill with no action has null
		const none = (id: number, by: number) => ({ ...replacedBy(id, by, ''), lastAction: null });
		const ny = jurisdictions([trackedBill({ id: 1, number: 'B1' }), none(3, 1), none(2, 1), replacedBy(4, 1, '2026-06-01')], {}).at(0);
		expect(ny?.bills.at(0)?.replaces.map((bill) => bill.number)).toEqual(['B2', 'B3', 'B4']);
		const loop = jurisdictions([none(2, 1), none(1, 2)], {}).at(0);
		expect(loop?.bills.find((bill) => bill.replacedBy === undefined)?.id).toBe(1);
	});

	it('treats a bill that replaced itself as standing', () => {
		const ny = jurisdictions([replacedBy(1, 1, '2026-06-01')], {}).at(0);
		expect(ny?.bills.at(0)?.replacedBy).toBeUndefined();
	});

	it('names the chamber a bill number is from, when the letters say', () => {
		expect(chamberVersion('A7332')).toBe("the Assembly's version");
		expect(chamberVersion('HB5')).toBe("the House's version");
		expect(chamberVersion('s5665b')).toBe("the Senate's version");
		expect(chamberVersion('s5665b', true)).toBe("The Senate's version");
		expect(chamberVersion('XB7')).toBeUndefined();
		expect(chamberVersion('77')).toBeUndefined();
	});
});

describe('quietJurisdictions', () => {
	it('lists the places with no bill, by name', () => {
		const quiet = quietJurisdictions(jurisdictions(fixtureSnapshot.bills, {}));
		expect(quiet).not.toContain('New York');
		expect(quiet[0]).toBe('Alabama');
		expect(quiet).toContain('U.S. Virgin Islands');
	});
});

describe('the pages', () => {
	it('dates the hub by the snapshot, or by the day it was written', () => {
		expect(hubPage(fixtureSnapshot)).toMatchObject({ updated: '2027-01-01', sources: [{ checked: '2026-12-14' }] });
		expect(hubPage(undefined)).toMatchObject({ updated: '2027-01-01', sources: [] });
	});

	it("titles a place's page by its name", () => {
		const places = jurisdictions(fixtureSnapshot.bills, {});
		const us = places.at(0);
		const ny = places.at(1);
		expect(us && jurisdictionPage(us, fixtureSnapshot)).toMatchObject({
			path: '/doula-legislation/federal',
			title: 'Bills about doulas in Congress'
		});
		expect(ny && jurisdictionPage(ny, fixtureSnapshot).description).toContain('the New York legislature');
	});

	it("titles a bill's page by its place, number and title, and dates it by the stage", () => {
		const ny = jurisdictions(fixtureSnapshot.bills, {}).at(1);
		const bill = ny?.bills.at(0);
		const undated = ny?.bills.at(2);
		if (ny === undefined || bill === undefined || undated === undefined) throw new Error('fixture bills missing');
		expect(billPage(ny, bill, fixtureSnapshot)).toMatchObject({
			path: '/doula-legislation/new-york/s8622-2025',
			title: 'New York S8622: Establishes a study regarding doula friendly work spaces; requires a report',
			updated: '2027-01-01'
		});
		expect(billPage(ny, bill, fixtureSnapshot).description).toContain('Passed both chambers, not yet law, June 2, 2026.');
		expect(billPage(ny, undated, fixtureSnapshot).description).toMatch(/^Passed one chamber\. /);
	});

	it('lists each place with a bill about doulas and each of its bills about doulas, and no other', () => {
		const quiet = trackedBill({ id: 50, jurisdiction: 'WA', title: 'Budget', description: '' });
		const list = jurisdictions([...fixtureSnapshot.bills, quiet], {});
		expect(legislationPages(list, fixtureSnapshot).map((page) => page.path)).toEqual([
			'/doula-legislation/federal',
			'/doula-legislation/federal/hb5-2025',
			'/doula-legislation/new-york',
			'/doula-legislation/new-york/s8622-2025',
			'/doula-legislation/new-york/s7780a-2023'
		]);
	});
});

describe('snapshotOf', () => {
	it('is none without a file, the file with one, and refuses a malformed one', () => {
		expect(snapshotOf({})).toBeUndefined();
		expect(snapshotOf({ a: fixtureSnapshot })).toBe(fixtureSnapshot);
		expect(() => snapshotOf({ a: { ...fixtureSnapshot, checkedOn: 'today' } })).toThrow(/not a legislation snapshot/);
	});
});

describe('LEGISLATION_NOTES', () => {
	it('keys each note by jurisdiction, number and first year, and every entry says something', () => {
		for (const [key, entry] of Object.entries(LEGISLATION_NOTES)) {
			expect(key).toMatch(/^[A-Z]{2} \S+ \d{4}$/);
			expect((entry.note ?? entry.exclude ?? '').trim()).not.toBe('');
		}
		expect(noteKey(trackedBill({ id: 8622 }))).toBe('NY S8622 2025');
	});
});

describe('stageStep (#3256)', () => {
	it('places each stage on the four steps, and a vetoed or failed bill on none', () => {
		expect(STAGE_STEPS).toBe(4);
		expect(stageStep('prefiled')).toBe(0);
		expect(stageStep('passed-one-chamber')).toBe(2);
		expect(stageStep('adopted')).toBe(4);
		expect(stageStep('vetoed')).toBeUndefined();
	});
});
