import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { jsonResponse } from '#lib/testResponse.js';
import type { ClaimSummary, ClaimVisitOption } from './claims/claim.js';
import ClaimsSection from './ClaimsSection.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';

const goto = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/navigation', () => ({ goto }));

const draft: ClaimSummary = { claimId: 'claim-1', version: 1, status: 'draft', lineCount: 2, createdAt: '2027-03-20T16:00:00Z', firstServiceDate: '2027-03-05', lastServiceDate: '2027-03-06', expectedCents: 16_874, statusState: 'not_sent', statusLabel: 'Not sent' };
const sent: ClaimSummary = { claimId: 'claim-0', version: 1, status: 'frozen', lineCount: 1, createdAt: '2027-03-01T16:00:00Z', firstServiceDate: '2027-02-20', lastServiceDate: '2027-02-20', statusState: 'with_payer', statusLabel: 'With New York Medicaid', statusSince: 'Mar 1, 2027' };

const open: ClaimVisitOption = {
	visitId: 'visit-1',
	serviceDate: '2027-03-05',
	renderingStaffId: 's-1',
	renderingName: 'Maya Chen',
	minutes: 45,
	payerName: 'New York Medicaid',
	pickable: true
};
const second: ClaimVisitOption = { ...open, visitId: 'visit-2', serviceDate: '2027-03-06' };
const billed: ClaimVisitOption = {
	...open,
	visitId: 'visit-3',
	serviceDate: '2027-03-01',
	pickable: false,
	reasonCode: 'on_claim',
	reason: 'Already on a Claim'
};

interface Setup {
	claims?: ClaimSummary[];
	visits?: ClaimVisitOption[];
	visitsStatus?: number;
	create?: () => Response;
	isPrivatePay?: boolean;
}

async function setup({ claims = [], visits = [], visitsStatus = 200, create, isPrivatePay }: Setup = {}) {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (init?.method === 'POST') return create?.() ?? jsonResponse({ claimId: 'claim-9' }, 201);
		if (path.endsWith('/visits')) return visitsStatus === 200 ? jsonResponse({ items: visits }) : jsonResponse({ message: 'No' }, visitsStatus);
		return jsonResponse({ items: claims });
	});
	await render(ClaimsSection, { practiceId: 'practice-1', engagementId: 'engagement-1', isPrivatePay });
}

const posts = () => apiFetchWithSession.mock.calls.filter(([, init]) => init?.method === 'POST');

describe('The Claims section of an Engagement (#3473)', () => {
	it('offers no Claim on care the Client pays for (#4900)', async () => {
		await setup({ isPrivatePay: true });

		await expect.element(page.getByText('Private pay, so no Claim to send')).toBeVisible();
		await expect.element(page.getByText(/^A request to a Payer/)).toBeVisible();
		expect(page.getByRole('button', { name: 'Start a Claim' }).elements()).toHaveLength(0);
	});

	it('says there is no Claim yet and offers to start one', async () => {
		await setup();

		await expect.element(page.getByText('No Claim yet.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Start a Claim' })).toBeVisible();
	});

	it('lists each Claim with its state and a link to open it', async () => {
		await setup({ claims: [draft, sent] });

		await expect.element(page.getByText('Not sent', { exact: true })).toBeVisible();
		await expect.element(page.getByText('With New York Medicaid', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Since Mar 1, 2027', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Mar 5, 2027 to Mar 6, 2027' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Feb 20, 2027' })).toBeVisible();
		await expect.element(page.getByText('$168.74')).toBeVisible();
		await expect.element(page.getByText('2 Visits', { exact: true })).toBeVisible();
		const hrefs = page.getByRole('link').all().map((link) => link.element().getAttribute('href'));
		expect(hrefs).toEqual([
			'/practices/practice-1/engagements/engagement-1/claims/claim-1',
			'/practices/practice-1/engagements/engagement-1/claims/claim-0'
		]);
	});

	it('names a failed read', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockResolvedValue(jsonResponse({ message: 'No' }, 500));
		await render(ClaimsSection, { practiceId: 'practice-1', engagementId: 'engagement-1' });

		await expect.element(page.getByRole('alert')).toHaveTextContent("We couldn't load the Claims.");

		apiFetchWithSession.mockResolvedValue(jsonResponse({ items: [] }));
		await page.getByRole('button', { name: 'Try again' }).click();

		await expect.element(page.getByText('No Claim yet.')).toBeVisible();
	});

	it('offers the Visits that can be claimed and says why each other one cannot', async () => {
		await setup({ visits: [open, billed] });
		await page.getByRole('button', { name: 'Start a Claim' }).click();

		await expect.element(page.getByRole('checkbox', { name: /Mar 5, 2027, 45 minutes/ })).toBeVisible();
		await expect.element(page.getByText('New York Medicaid')).toBeVisible();
		await expect.element(page.getByText('Already on a Claim')).toBeVisible();
		expect(page.getByRole('checkbox').elements()).toHaveLength(1);
	});

	it('drafts a Claim from the chosen Visits and opens it', async () => {
		await setup({ visits: [open, second] });
		await page.getByRole('button', { name: 'Start a Claim' }).click();
		await page.getByRole('checkbox', { name: /Mar 6, 2027/ }).click();
		await page.getByRole('button', { name: 'Draft the Claim' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-1/engagements/engagement-1/claims/claim-9'));
		const [, init] = defined(posts()[0]);
		expect(sentJson(init)).toEqual({ visitIds: ['visit-2'] });
	});

	it('asks for a Visit when none is chosen', async () => {
		await setup({ visits: [open] });
		await page.getByRole('button', { name: 'Start a Claim' }).click();
		await page.getByRole('button', { name: 'Draft the Claim' }).click();

		await expect.element(page.getByText('Choose at least one Visit to claim')).toBeVisible();
		expect(posts()).toHaveLength(0);
	});

	it('says when no Visit can go on a Claim, and cancels', async () => {
		await setup({ visits: [billed] });
		await page.getByRole('button', { name: 'Start a Claim' }).click();

		await expect.element(page.getByText('No Visit can go on a Claim yet.')).toBeVisible();
		expect(page.getByRole('button', { name: 'Draft the Claim' }).elements()).toHaveLength(0);
		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(page.getByRole('button', { name: 'Start a Claim' })).toHaveFocus();
	});

	it('shows the Staff-facing refusal when drafting is refused', async () => {
		await setup({
			visits: [open],
			create: () => jsonResponse({ code: 'conflict', message: 'A Visit you chose is already on a Claim or a Superbill that is not void' }, 409)
		});
		await page.getByRole('button', { name: 'Start a Claim' }).click();
		await page.getByRole('checkbox', { name: /Mar 5, 2027/ }).click();
		await page.getByRole('button', { name: 'Draft the Claim' }).click();

		await expect.element(page.getByText('A Visit you chose is already on a Claim or a Superbill that is not void')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('says so when the Visits cannot be read', async () => {
		await setup({ visitsStatus: 500 });
		await page.getByRole('button', { name: 'Start a Claim' }).click();

		await expect.element(page.getByText('We could not load the Visits.')).toBeVisible();
	});
});
