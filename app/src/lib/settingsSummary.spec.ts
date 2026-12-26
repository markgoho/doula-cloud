import { describe, expect, it, vi } from 'vitest';
import { jsonResponse } from './testResponse.js';
import {
	blockedAddressesValue,
	loadSettingsSummary,
	type SettingKey,
	shownSettings,
	MAY_CHANGE,
	onCallValue,
	questionsValue,
	ratesValue,
	websiteValue
} from './settingsSummary.js';
import { requestLinkValue, type RequestLink } from './requestLink.js';
import type { PracticeWebsite } from './website.js';

const unanswered: PracticeWebsite = {
	mode: 'undeclared',
	ownUrl: '',
	serviceDescription: '',
	cancellationPolicy: '',
	updatedBy: '',
	updatedAt: '',
	pageState: '',
	pageCheckedAt: '',
	pageCheckDetail: '',
	pageUrl: ''
};

const emptyTimezone = () => Promise.resolve(jsonResponse({ timezone: '' }));

const oneSuggestion = (path: string) =>
	Promise.resolve(jsonResponse(path.endsWith('/suggestions') ? { items: [{}] } : { allowed: true, address: '', items: [] }));

async function valueOf(key: SettingKey, fetcher: Parameters<typeof loadSettingsSummary>[0], session: Parameters<typeof loadSettingsSummary>[2]) {
	const summary = await loadSettingsSummary(fetcher, 'practice-1', session);
	return summary[key];
}

describe('the Contract setting', () => {
	it.each([
		{ prose: 'Terms', isStarting: true, text: 'Starting terms' },
		{ prose: 'Terms', isStarting: false, text: 'Written' },
		{ prose: ' ', isStarting: false, text: 'Not written yet' }
	])('reads $text', async ({ prose, isStarting, text }) => {
		const value = await valueOf('contractTemplate', () => Promise.resolve(jsonResponse({ prose, isStarting })), { roles: ['owner'] });

		expect(value).toEqual({ text });
	});
});

describe('the Settings index values', () => {
	it('says where a Client finds the Practice, as a link only when there is an address', () => {
		expect(websiteValue(unanswered)).toEqual({ text: 'Not answered yet' });
		expect(websiteValue({ ...unanswered, mode: 'own', ownUrl: 'https://rochesterdoulas.com' })).toEqual({
			text: 'https://rochesterdoulas.com',
			href: 'https://rochesterdoulas.com'
		});
		expect(websiteValue({ ...unanswered, mode: 'hosted', pageState: 'failed' })).toEqual({
			text: "Your page couldn't be loaded"
		});
		expect(websiteValue({ ...unanswered, mode: 'hosted', pageState: 'pending' })).toEqual({
			text: 'Your page is being published'
		});
	});

	it('words the counts and rules a person reads', () => {
		expect(questionsValue(0)).toBe('No questions yet');
		expect(questionsValue(1)).toBe('1 question');
		expect(onCallValue({ startRule: 'gestational_week', startWeek: 37, graceDays: 1, changesAt: '19:30' })).toBe(
			'From week 37, until 1 day past the due date, changes over at 7:30pm'
		);
		expect(
			ratesValue({ rates: [{ kind: 'birth', amountCents: 180_000 }, { kind: 'postpartum' }], postpartumHours: {} })
		).toBe('Birth $1,800.00');
		expect(
			ratesValue({
				rates: [
					{ kind: 'birth', amountCents: 250_000 },
					{ kind: 'postpartum', amountCents: 180_000 }
				],
				postpartumHours: { includedMinutes: 720, hourlyCents: 4500, overnightHourlyCents: 5500 }
			})
		).toBe('Birth $2,500.00 with 12 postpartum hours, postpartum $1,800.00, postpartum $45.00 an hour, $55.00 overnight');
		expect(ratesValue({ rates: [{ kind: 'birth' }, { kind: 'postpartum' }], postpartumHours: { includedMinutes: 60 } })).toBe(
			'1 postpartum hour with a birth'
		);
		expect(ratesValue({ rates: [{ kind: 'birth' }, { kind: 'postpartum' }], postpartumHours: {} })).toBe('Not set');
		expect(blockedAddressesValue(0)).toBe('None');
		expect(blockedAddressesValue(1)).toBe('1 address');
	});

	it.each(['name', 'website', 'requestLink', 'planTemplates', 'carePlan', 'birthPlan', 'contractTemplate'] as const)('gives %s to an Owner and an Admin and to no Doula', (key) => {
		expect(MAY_CHANGE[key]({ roles: ['owner'] })).toBe(true);
		expect(MAY_CHANGE[key]({ roles: ['admin'] })).toBe(true);
		expect(MAY_CHANGE[key]({ roles: ['doula'] })).toBe(false);
	});

	it('says where the request link stands, and gives its address only once live', () => {
		const link: RequestLink = {
			enabled: true,
			state: 'pending',
			pageCheckedAt: '',
			pageCheckDetail: '',
			linkUrl: '',
			snippet: '',
			updatedBy: '',
			updatedAt: '',
			forTesting: false
		};
		const address = 'https://doula.cloud/p/rochester-doulas/request';

		expect(requestLinkValue({ ...link, enabled: false, state: 'off' })).toEqual({ text: 'Off' });
		expect(requestLinkValue(link)).toEqual({ text: 'On, being published' });
		expect(requestLinkValue({ ...link, state: 'failed' })).toEqual({ text: "On, but your page couldn't be loaded" });
		expect(requestLinkValue({ ...link, state: 'live', linkUrl: address })).toEqual({ text: address, href: address });
		expect(requestLinkValue({ ...link, state: 'live', linkUrl: address, forTesting: true })).toEqual({ text: 'On, not published' });
		expect(requestLinkValue({ ...link, enabled: false, state: 'off', forTesting: true })).toEqual({ text: 'Off' });
	});

	it('draws the deletion section for an Owner alone', () => {
		expect(MAY_CHANGE.delete({ roles: ['owner'] })).toBe(true);
		expect(MAY_CHANGE.delete({ roles: ['admin'] })).toBe(false);
	});
});

describe('loadSettingsSummary', () => {
	it('says a setting nobody has answered is not set', async () => {
		const answers: Record<string, unknown> = {
			timezone: { timezone: '' },
			'urgent-calls': { phone: '', line: '' },
			'billing-details': { billingName: '', ein: '', npi: '' },
			'contract-template': { prose: '  ' },
			'mfa-required/impact': { required: false, withoutSecondFactor: 0 }
		};
		const fetcher = (path: string) => {
			const key = path.replace(/^\/api\/practices\/practice-1\//, '');
			const body = answers[key];
			return Promise.resolve(body === undefined ? jsonResponse({ message: 'no' }, 500) : jsonResponse(body));
		};

		const summary = await loadSettingsSummary(fetcher, 'practice-1', { roles: ['owner'] });

		expect(summary.timezone).toEqual({ text: 'Not set' });
		expect(summary.billingDetails).toEqual({ text: 'Not set' });
		expect(summary.urgentCalls).toEqual({ text: 'Not set' });
		expect(summary.contractTemplate).toEqual({ text: 'Not written yet' });
		expect(summary.mfa).toEqual({ text: 'Off' });
		expect(summary.website).toBe('unavailable');
	});

	it('reads three at a time and reports each value as it lands', async () => {
		let inFlight = 0;
		let most = 0;
		const fetcher = async () => {
			inFlight += 1;
			most = Math.max(most, inFlight);
			await new Promise((resolve) => { setTimeout(resolve, 5); });
			inFlight -= 1;
			return jsonResponse({ message: 'no' }, 500);
		};
		const landed: string[] = [];

		await loadSettingsSummary(fetcher, 'practice-1', { roles: ['owner'] }, (key) => {
			landed.push(key);
		});

		expect(most).toBe(3);
		expect(landed).toContain('carePlan');
		expect(landed).toContain('birthPlan');
	});

	it('shows a Doula the templates to read, and an Owner every setting she may change', () => {
		expect(shownSettings({ roles: ['doula'] })).toEqual(['carePlan', 'birthPlan', 'contractTemplate']);
		expect(shownSettings({ roles: ['owner'] })).toContain('delete');
		expect(shownSettings({ roles: ['owner'] })).not.toContain('planTemplates');
		expect(shownSettings({ roles: ['admin'] })).toEqual(expect.arrayContaining(['carePlan', 'birthPlan', 'contractTemplate']));
	});

	it('asks for no rate card for a Doula, employee or contractor (#4389)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ message: 'no' }, 500));

		await loadSettingsSummary(fetcher, 'practice-1', { roles: ['doula'] });

		expect(fetcher.mock.calls.map(([path]) => path as string)).not.toContain('/api/practices/practice-1/rates');
	});

	it('shows the number for urgent calls as a person reads it (#3933)', async () => {
		const set = vi.fn().mockResolvedValue(jsonResponse({ phone: '+15855550142', line: 'Labor' }));
		expect(await valueOf('urgentCalls', set, { roles: ['admin'] })).toEqual({ text: '(585) 555-0142' });
		expect(MAY_CHANGE.urgentCalls({ roles: ['admin'] })).toBe(true);
		expect(MAY_CHANGE.urgentCalls({ roles: ['doula'] })).toBe(false);
	});

	it('shows the usual weeks of care for each kind (ADR-0090)', async () => {
		const set = vi.fn().mockResolvedValue(jsonResponse({ birthWeeks: 6, postpartumWeeks: 12 }));
		expect(await valueOf('careLength', set, { roles: ['admin'] })).toEqual({ text: 'Birth 6 weeks, postpartum 12 weeks' });
	});

	it('says a timezone never set is not set', async () => {
		expect(await valueOf('timezone', emptyTimezone, { roles: ['admin'] })).toEqual({ text: 'Not set' });
	});

	it('says which AI assistants are connected and what waits, where they are on (#4636)', async () => {
		expect(await valueOf('assistants', oneSuggestion, { roles: ['owner'], flags: ['assistants'] })).toEqual({
			text: 'None connected, 1 Suggestion waiting'
		});
		expect(shownSettings({ roles: ['admin'], flags: ['assistants'] })).toContain('assistants');
		expect(shownSettings({ roles: ['owner'] })).not.toContain('assistants');
	});

	it('says Medicaid billing is off, reads nothing about Claims and shows no Claim charges (#4608)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ message: 'no' }, 500));

		const summary = await loadSettingsSummary(fetcher, 'practice-1', { roles: ['owner'] });

		expect(summary.billingSetup).toEqual({ text: 'Off' });
		expect(summary.claimCharges).toBeUndefined();
		const read = fetcher.mock.calls.map(([path]) => path as string);
		expect(read.filter((path) => /claim-charges|billing-setup/.test(path))).toEqual([]);
	});
});
