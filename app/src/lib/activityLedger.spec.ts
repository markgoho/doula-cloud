import { describe, expect, it, vi } from 'vitest';

import { jsonResponse } from './testResponse.js';
import {
	activityIcon,
	clientActivityText,
	describeActivityAction,
	loadPortalActivityPage,
	type ActivityEntry
} from './activityLedger.js';
import { titledActions } from './activityEntry.js';
import { iconManifest } from './components/atoms/Icon/manifest.js';

describe('describeActivityAction', () => {
	it.each([
		['invoice_raised', 'Invoice raised'],
		['contract_signed', 'Contract signed'],
		['created', 'Created'],
		['engagement_created', 'Engagement created']
	])('turns %s into %s', (action, want) => {
		expect(describeActivityAction(action)).toBe(want);
	});
});

describe('activityIcon', () => {
	it('gives every labeled action an icon from the manifest', () => {
		for (const action of titledActions()) expect(iconManifest).toContain(activityIcon(action));
	});

	it.each([
		['visit_logged', 'calendar-blank'],
		['offer_sent', 'handshake'],
		['contract_signed', 'signature'],
		['invoice_paid', 'receipt'],
		['payment_recorded', 'receipt'],
		['birth_plan_acknowledged', 'clipboard-text'],
		['on_call_rule_changed', 'phone-call'],
		['contract_amount_overridden', 'hand-coins'],
		['an_action_not_yet_met', 'clock-counter-clockwise']
	])('reads %s as %s', (action, icon) => {
		expect(activityIcon(action)).toBe(icon);
	});

	it('leaves no Engagement action on the default', () => {
		const engagementFamilies = /^(visit|offer|contract|invoice|payment|birth_plan|care_plan|on_call|coverage_gap|doula)_/;
		const onDefault = titledActions().filter(
			(action) => engagementFamilies.test(action) && activityIcon(action) === 'clock-counter-clockwise'
		);
		expect(onDefault).toEqual([]);
	});
});

const clientWords = () => ({ accessor: clientActivityText });


describe('loadPortalActivityPage', () => {
	it('reads the portal path', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadPortalActivityPage(fetcher, 'engagement-1', '');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/engagement-1/activity');
	});

	it('encodes a cursor onto the next page', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ items: [], hasMore: false }));

		await loadPortalActivityPage(fetcher, 'engagement-1', 'a b/c');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/engagement-1/activity?cursor=a%20b%2Fc');
	});

	it('throws a refusal, so PaginatedList can catch it', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('nope', 403));

		await expect(loadPortalActivityPage(fetcher, 'engagement-1', '')).rejects.toThrow('nope');
	});
});

const entry = (overrides: Partial<ActivityEntry> = {}): ActivityEntry => ({
	action: 'visit_reassigned',
	actorKind: 'staff',
	actorName: 'Renata Ruiz',
	createdAt: '2026-03-04T10:00:00Z',
	...overrides
});

describe('clientActivityText (#708)', () => {
	it('says the register phrase, not the raw action, for the row the ticket names', () => {
		const what = clientWords();

		expect(what.accessor(entry({ action: 'birth_plan_edited' }))).toBe('Your birth plan was updated.');
	});

	it('never names a Staff member a subject name would carry (#1148)', () => {
		const what = clientWords();

		expect(
			what.accessor(entry({ action: 'birth_plan_edited', subjectName: 'Renata Alvarez' }))
		).toBe('Your birth plan was updated.');
	});

	it('refuses an action the register does not phrase', () => {
		const what = clientWords();

		expect(() => what.accessor(entry({ action: 'offer_sent' }))).toThrow('no Client wording');
	});
});
