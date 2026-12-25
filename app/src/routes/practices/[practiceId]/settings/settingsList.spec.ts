import { describe, expect, it } from 'vitest';
import { practiceSession } from '../../../routeFixture.js';
import { isQuestionPath, settingGroups, settingPath } from './settingsList.js';

function labels(roles: Parameters<typeof practiceSession>[0]) {
	return settingGroups('p', practiceSession(roles).session).flatMap((group) => group.rows.map((row) => row.label));
}

describe('settingGroups', () => {
	it('gives an Owner six headed groups, Care Plan and Birth Plan as two rows, and Activity', () => {
		const groups = settingGroups('p', practiceSession(['owner']).session);

		expect(groups.map((group) => group.heading)).toEqual([
			'Practice',
			'Care',
			'Getting paid',
			'Insurance',
			'Security',
			'DoulaCloud account'
		]);
		const names = groups.flatMap((group) => group.rows.map((row) => row.label));
		expect(names).toContain('Care Plan');
		expect(names).toContain('Birth Plan');
		expect(names).toContain('Activity');
		expect(names.at(-1)).toBe('Delete this Practice');
	});

	it('gives an Admin Activity and not the Owner-only settings', () => {
		const names = labels(['admin']);

		expect(names).toContain('Activity');
		expect(names).toEqual(expect.arrayContaining(['Practice name', 'Website', 'Request link']));
		expect(names).not.toContain('Two-factor authentication for all Staff');
	});

	it('gives a Doula the templates to read, Activity, and no group that would be empty', () => {
		const groups = settingGroups('p', practiceSession(['doula']).session);

		expect(groups.flatMap((group) => group.rows.map((row) => row.label))).toEqual([
			'Care Plan',
			'Birth Plan',
			'Contract',
			'Activity'
		]);
		expect(groups.every((group) => group.rows.length > 0)).toBe(true);
	});
});

const insurance = (flags?: ['medicaid-billing']) =>
	settingGroups('p', practiceSession(['owner'], { flags }).session)
		.find((group) => group.heading === 'Insurance')
		?.rows.map((row) => row.label);

describe('settingGroups, by whether Medicaid billing is on (#4608)', () => {
	it('names Claims and its charges with it on, and only Medicaid billing with it off', () => {
		expect(insurance(['medicaid-billing'])).toEqual(['Billing details', 'Claim charges', 'Claims']);
		expect(insurance()).toEqual(['Billing details', 'Medicaid billing']);
	});
});

const security = (roles: string[], flags?: ['assistants']) =>
	settingGroups('p', practiceSession(roles, { flags }).session)
		.find((group) => group.heading === 'Security')
		?.rows.map((row) => row.label);

describe('settingGroups, by whether AI assistants are on (#4636)', () => {
	it('has a row for an Owner and an Admin with them on, and none with them off', () => {
		expect(security(['owner'], ['assistants'])).toContain('AI assistants');
		expect(security(['admin'], ['assistants'])).toContain('AI assistants');
		expect(security(['owner'])).not.toContain('AI assistants');
		expect(security(['doula'], ['assistants'])).toBeUndefined();
	});
});

describe('settingPath', () => {
	it('is the segments after settings', () => {
		expect(settingPath('/practices/p/settings/client-fields/kind')).toEqual(['client-fields', 'kind']);
		expect(settingPath('/practices/p/settings')).toEqual([]);
		expect(settingPath('/practices/p')).toEqual([]);
	});
});

describe('isQuestionPath', () => {
	it.each([
		[['client-fields', 'question-1'], true],
		[['plan-templates', 'care_plan', 'question-1'], true],
		[['payments', 'payment-terms'], false],
		[['client-fields'], false]
	])('says %j is a question over its list: %s', (steps, isQuestion) => {
		expect(isQuestionPath(steps)).toBe(isQuestion);
	});
});
