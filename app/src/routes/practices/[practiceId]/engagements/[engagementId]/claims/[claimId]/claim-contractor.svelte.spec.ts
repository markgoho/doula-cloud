import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { practiceSession, toPageState } from '../../../../../../routeFixture.js';
import { jsonResponse } from '#lib/testResponse.js';
import { fixture, lateDraft, paidByLine } from './page.fixture.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties } from './$types';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { mailingRows, spokenAnswerRows } from '../claim.js';
import { defined } from '#testing/defined.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
Object.assign(pageState, toPageState(fixture));
pageState.data = { ...pageState.data, session: { ...practiceSession(['doula']).session, isContractor: true } };

// The Claim as the BFF sends it to a contractor: no key holds an amount.
const amountKeys = new Set(['chargeCents', 'expectedCents', 'rateCents', 'rateEffectiveFrom', 'paidCents', 'differenceCents', 'clientCents', 'compared', 'atLeast']);
const closed: unknown = JSON.parse(
	JSON.stringify({ ...paidByLine, claimStatus: { ...paidByLine.claimStatus, label: 'Paid in part', reason: 'The most this program pays for this service has been reached.' } }, (key, value: unknown) =>
		amountKeys.has(key) ? undefined : value
	)
);

describe('The Claim screen for a contractor (#4401)', () => {
	it('shows dates, status and the payer\'s reason, and no amount or words for a missing one', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation(() => jsonResponse(closed));
		await render(Page, { data: fixture.component.props?.data as PageProperties['data'], params: fixture.params });

		const second = page.getByRole('region', { name: 'Line 2, Mar 2, 2027' });
		await expect.element(second.getByText('The most this program pays for this service has been reached').first()).toBeVisible();
		await expect.element(second.getByText('T1032')).toBeVisible();
		expect(document.body.textContent).not.toMatch(/\$|No charge set|Expected amount not known|NaN|undefined/);
	});

	it('tells a contractor who mails a Claim where the charges come from', () => {
		const paper = defined(lateDraft.late?.paper);
		const reason = { code: '4', label: 'L', show: 'S', days: 30 };

		expect(mailingRows('PCN', paper, reason, 'By then', true)).toContainEqual({ label: 'Charges on the form', value: 'Ask an Owner or Admin' });
		expect(mailingRows('PCN', paper, reason, 'By then').map((row) => row.label)).not.toContain('Charges on the form');
	});

	it('names a remittance that replaced a call without its amount', () => {
		const said = { givenBy: 'phone', answer: 'denied', spokeTo: 'Lee', answeredOn: '2027-03-24', recordedByName: 'Maya', recordedOn: '2027-03-24', replaced: true } as const;

		expect(spokenAnswerRows({ ...said, sentSince: { on: '2027-03-25', isRemittance: true } })).toContainEqual({ label: 'Replaced by payment details', value: 'Mar 25, 2027' });
	});
});
