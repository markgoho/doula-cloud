import { describe, expect, it } from 'vitest';
import { jsonResponse } from './testResponse.js';
import {
	blockedAddressesValue,
	loadSettingsSummary,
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

describe('the Settings index values', () => {
	it('says where a Client finds the Practice, as a link only when there is an address', () => {
		expect(websiteValue(unanswered)).toEqual({ text: 'Not answered yet' });
		expect(websiteValue({ ...unanswered, mode: 'own', ownUrl: 'https://rochesterdoulas.com' })).toEqual({
			text: 'https://rochesterdoulas.com',
			href: 'https://rochesterdoulas.com'
		});
		expect(websiteValue({ ...unanswered, mode: 'hosted', pageState: 'failed' })).toEqual({
			text: 'Your page could not be loaded'
		});
		expect(websiteValue({ ...unanswered, mode: 'hosted', pageState: 'pending' })).toEqual({
			text: 'Your page is being published'
		});
	});

	it('words the counts and rules a person reads', () => {
		expect(questionsValue(0)).toBe('No questions yet');
		expect(questionsValue(1)).toBe('1 question');
		expect(onCallValue({ startRule: 'gestational_week', startWeek: 37, graceDays: 1 })).toBe(
			'From week 37, until 1 day past the due date'
		);
		expect(
			ratesValue([
				{ kind: 'birth', amountCents: 180_000 },
				// eslint-disable-next-line unicorn/no-null -- a real API response's JSON null, for a kind with no rate set
				{ kind: 'postpartum', amountCents: null }
			])
		).toBe('Birth: $1,800.00. Postpartum: no rate');
		expect(blockedAddressesValue(0)).toBe('None');
		expect(blockedAddressesValue(1)).toBe('1 address');
	});

	// #3174: an Admin reads the request link's state and address; only an
	// Owner has the switch, which the screen draws and the BFF refuses.
	it('shows the request link to an Owner and an Admin and to no Doula', () => {
		expect(MAY_CHANGE.requestLink({ roles: ['owner'] })).toBe(true);
		expect(MAY_CHANGE.requestLink({ roles: ['admin'] })).toBe(true);
		expect(MAY_CHANGE.requestLink({ roles: ['doula'] })).toBe(false);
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
		expect(requestLinkValue({ ...link, state: 'failed' })).toEqual({ text: 'On, but your page could not be loaded' });
		expect(requestLinkValue({ ...link, state: 'live', linkUrl: address })).toEqual({ text: address, href: address });
		expect(requestLinkValue({ ...link, state: 'live', linkUrl: address, forTesting: true })).toEqual({ text: 'On, not published' });
		expect(requestLinkValue({ ...link, enabled: false, state: 'off', forTesting: true })).toEqual({ text: 'Off' });
	});

	it('draws the deletion section for an Owner alone', () => {
		expect(MAY_CHANGE.delete({ roles: ['owner'] })).toBe(true);
		expect(MAY_CHANGE.delete({ roles: ['admin'] })).toBe(false);
	});

	// #2244: plans/mount.go's PUT is OwnerOnly (#1407), so the Plan
	// Templates are the Owner's to change, as the Contract Template is.
	it('gives the Plan Templates and the Contract Template to an Owner alone', () => {
		for (const key of ['planTemplates', 'contractTemplate'] as const) {
			expect(MAY_CHANGE[key]({ roles: ['owner'] })).toBe(true);
			expect(MAY_CHANGE[key]({ roles: ['admin'] })).toBe(false);
			expect(MAY_CHANGE[key]({ roles: ['doula'] })).toBe(false);
		}
	});
});

describe('loadSettingsSummary', () => {
	it('says a setting nobody has answered is not set', async () => {
		const answers: Record<string, unknown> = {
			timezone: { timezone: '' },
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
		expect(summary.contractTemplate).toEqual({ text: 'Not written yet' });
		expect(summary.mfa).toEqual({ text: 'Off' });
		expect(summary.website).toBe('unavailable');
	});
});
