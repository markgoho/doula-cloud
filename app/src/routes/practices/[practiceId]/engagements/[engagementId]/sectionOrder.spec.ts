import { describe, expect, it } from 'vitest';
import { recordHeadings, tabOf, type RecordHeadingsInput } from './sectionOrder.js';

const none: RecordHeadingsInput = {
	isOnCallShown: false,
	hasHours: false,
	isOffersVisible: false,
	isDoulaFeesVisible: false,
	isSuperbillsVisible: false,
	isClaimsVisible: false
};
const every: RecordHeadingsInput = {
	isOnCallShown: true,
	hasHours: true,
	isOffersVisible: true,
	isDoulaFeesVisible: true,
	isSuperbillsVisible: true,
	isClaimsVisible: true
};

describe('recordHeadings', () => {
	it('draws the same parts in the same order for every reader', () => {
		expect(recordHeadings(none)).toEqual(['Visits', 'Care Plan', 'Birth Plan', 'Messages', 'Contract', 'Invoices', 'Payer', 'Birth outcome', 'Kind of care']);
	});

	it('adds what the care and the reader have, each in its place', () => {
		expect(recordHeadings(every)).toEqual([
			'On call',
			'Visits',
			'Hours',
			'Care Plan',
			'Birth Plan',
			'Messages',
			'Contract',
			'Invoices',
			'Payer',
			'Superbills',
			'Claims',
			'Birth outcome',
			'Kind of care',
			'Offers',
			'Doula fees'
		]);
	});
});

describe('tabOf', () => {
	it('gives each part the tab it stands in, and a page under Summary none', () => {
		expect(tabOf('Birth Plan')).toBe('Birth Plan');
		expect(tabOf('Hours')).toBe('Visits');
		expect(tabOf('Payer')).toBe('Invoices');
		expect(tabOf('Superbills')).toBe('Invoices');
		expect(tabOf('Claims')).toBe('Invoices');
		expect(tabOf('Offers')).toBeUndefined();
		expect(tabOf('Activity')).toBeUndefined();
	});
});
