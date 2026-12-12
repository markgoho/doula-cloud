import { describe, expect, it } from 'vitest';
import { fixtureSnapshot, trackedBill } from '../routes/doula-legislation/fixture.js';
import {
	hubPage,
	jurisdictionName,
	jurisdictionPage,
	jurisdictionPath,
	jurisdictions,
	legislatureOf,
	isAboutDoulas,
	noteKey,
	placeSummary,
	quietJurisdictions,
	recentActions,
	sessions,
	snapshotOf,
	withUtm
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
		const ny = list[1];
		expect(ny?.bills.map((bill) => bill.number)).toEqual(['S8622', 'S7780A']);
		expect(ny?.bills[0]).toMatchObject({
			note: 'A note.',
			href: 'https://www.nysenate.gov/legislation/bills/2025/S8622?utm_source=doula.cloud&utm_medium=referral'
		});
		expect(ny?.bills[1]?.href).toBe('https://legiscan.com/NY/bill/S7780/2025?utm_source=doula.cloud&utm_medium=referral');
		expect(ny?.bills[1]?.note).toBeUndefined();
		expect(ny?.aboutDoulas).toBe(2);
	});

	it('sorts states by name', () => {
		const list = jurisdictions([trackedBill({ id: 1, jurisdiction: 'WA' }), trackedBill({ id: 2, jurisdiction: 'AL' })], {});
		expect(list.map((place) => place.name)).toEqual(['Alabama', 'Washington']);
	});
});

describe('sessions', () => {
	it('groups newest first and splits bills about doulas from bills that only mention them', () => {
		const [ny] = jurisdictions(
			fixtureSnapshot.bills.filter((bill) => bill.jurisdiction === 'NY'),
			{}
		);
		const groups = sessions(ny?.bills ?? []);
		expect(groups.map((group) => group.title)).toEqual(['2025-2026 General Assembly', '2023-2024 General Assembly']);
		expect(groups[0]?.about.map((bill) => bill.number)).toEqual(['S8622']);
		expect(groups[0]?.mentions.map((bill) => bill.number)).toEqual(['S100']);
		expect(groups[1]?.adjourned).toBe(true);
	});

	it('orders two sessions that start the same year by title', () => {
		const special = { title: '2025 Special Session', yearStart: 2025, yearEnd: 2025, adjourned: true, special: true };
		const [place] = jurisdictions([trackedBill({ id: 1 }), trackedBill({ id: 2, session: special })], {});
		expect(sessions(place?.bills ?? []).map((group) => group.title)).toEqual([
			'2025 Special Session',
			'2025-2026 General Assembly'
		]);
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

const bills = (n: number) => Array.from({ length: n }, (_, index) => trackedBill({ id: index + 1 }));

describe('placeSummary', () => {
	it('counts bills about doulas, then the ones that only mention them', () => {
		expect(placeSummary({ bills: bills(3), aboutDoulas: 2 })).toBe('2 bills about doulas, 1 more that only mentions them');
		expect(placeSummary({ bills: bills(4), aboutDoulas: 1 })).toBe('1 bill about doulas, 3 more that only mention them');
		expect(placeSummary({ bills: bills(2), aboutDoulas: 2 })).toBe('2 bills about doulas');
		expect(placeSummary({ bills: bills(1), aboutDoulas: 0 })).toBe('1 bill that only mentions doulas');
		expect(placeSummary({ bills: bills(2), aboutDoulas: 0 })).toBe('2 bills that only mention doulas');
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
		expect(hubPage(fixtureSnapshot)).toMatchObject({ updated: '2026-12-14', sources: [{ checked: '2026-12-14' }] });
		expect(hubPage(undefined)).toMatchObject({ updated: '2026-12-12', sources: [] });
	});

	it("titles a place's page by its name", () => {
		const [us, ny] = jurisdictions(fixtureSnapshot.bills, {});
		expect(us && jurisdictionPage(us, fixtureSnapshot)).toMatchObject({
			path: '/doula-legislation/federal',
			title: 'Bills about doulas in Congress'
		});
		expect(ny && jurisdictionPage(ny, fixtureSnapshot).description).toContain('the New York legislature');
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
