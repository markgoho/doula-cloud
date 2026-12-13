import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { jsonResponse } from '#lib/testResponse.js';
import { centsToDollars, dollarsToCents } from './superbills/superbill.js';
import SuperbillSection from './SuperbillSection.svelte';

// jscpd:ignore-start -- the spec's own mocks of the API and navigation, which a spec file must declare itself
const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));
// jscpd:ignore-end

const list = {
	items: [
		{ superbillId: 'sb-1', status: 'draft', createdAt: '2027-03-20T16:00:00Z', lineCount: 1, totalCents: 5000 },
		{ superbillId: 'sb-2', status: 'issued', reference: 'SB-0001', createdAt: '2027-03-01T16:00:00Z', issuedAt: '2027-03-02T16:00:00Z', lineCount: 3, totalCents: 450_000 }
	],
	hasMore: false,
	amountPaidCents: 450_000
};

async function setup(respond: (path: string, init?: RequestInit) => Promise<Response> | Response) {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	apiFetchWithSession.mockImplementation(respond);
	await render(SuperbillSection, { practiceId: 'practice-1', engagementId: 'engagement-1' });
}

describe('The Superbills section of an Engagement (#3392)', () => {
	it('lists each Superbill with its state and the way into a draft', async () => {
		await setup(() => jsonResponse(list));

		await expect.element(page.getByText('SB-0001, Issued')).toBeVisible();
		await expect.element(page.getByText('Superbill, Draft')).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Prepare' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1/superbills/sb-1');
		expect(page.getByRole('link', { name: 'Prepare' }).elements()).toHaveLength(1);
	});

	it('says so when there is none', async () => {
		await setup(() => jsonResponse({ ...list, items: [] }));

		await expect.element(page.getByText('No Superbill yet.')).toBeVisible();
	});

	it('starts a draft and goes to it', async () => {
		await setup((_path, init) => (init?.method === 'POST' ? jsonResponse({ superbillId: 'sb-9' }, 201) : jsonResponse({ ...list, items: [] })));

		await page.getByRole('button', { name: 'Start a Superbill' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-1/engagements/engagement-1/superbills/sb-9'));
	});

	it('says why a draft could not be started', async () => {
		await setup((_path, init) =>
			init?.method === 'POST' ? jsonResponse({ code: 'FORBIDDEN', message: 'Not allowed.' }, 403) : jsonResponse({ ...list, items: [] })
		);

		await page.getByRole('button', { name: 'Start a Superbill' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('Not allowed.');
	});

	it('says when the list could not be read', async () => {
		await setup(() => jsonResponse({ code: 'INTERNAL', message: 'list read failed' }, 500));

		await expect.element(page.getByRole('alert')).toHaveTextContent('list read failed');
	});
});

describe('Charges typed as dollars', () => {
	it.each([
		['50', 5000],
		['50.5', 5050],
		['$1,0', undefined],
		['0.05', 5],
		['abc', undefined],
		['', undefined]
	])('reads %j as %j cents', (text, cents) => {
		expect(dollarsToCents(text)).toBe(cents);
	});

	it('writes cents as dollars', () => {
		expect(centsToDollars(5050)).toBe('50.50');
	});
});
