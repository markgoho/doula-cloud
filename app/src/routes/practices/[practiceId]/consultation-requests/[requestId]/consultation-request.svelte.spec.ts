import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { ConsultationRequestDetail } from '#lib/consultationRequest.js';
import { takeIntakeHandoff, takeIntakeRequest } from '#lib/intakeHandoff.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { detail as base, fixture } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';

// jscpd:ignore-start -- vi.mock is hoisted per file, so each spec of a route restates the same module mocks
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));
const gotoWithOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ gotoWithOutcome, takeOutcome: () => {} }));

// jscpd:ignore-end

const { practiceId, requestId } = fixture.params;
const path = `/api/practices/${practiceId}/consultation-requests/${requestId}`;

beforeEach(() => {
	apiFetchWithSession.mockReset();
	gotoWithOutcome.mockReset();
});

async function setup(detail: ConsultationRequestDetail = base, status = 200) {
	apiFetchWithSession.mockImplementation((url: string) =>
		Promise.resolve(url === path ? jsonResponse(detail, status) : jsonResponse({}, 200))
	);
	await render(Page, {});
	if (status === 200) await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
}

describe('a waiting Consultation Request', () => {
	it('shows who wrote, how to reach them, and when it will be deleted', async () => {
		await setup();

		await expect.element(testPage.getByText(base.email!)).toBeVisible();
		await expect.element(testPage.getByText('(585) 555-0147')).toBeVisible();
		await expect.element(testPage.getByText('Dec 1, 2026', { exact: false }).first()).toBeVisible();
		await expect.element(testPage.getByText('Deleted on')).toBeVisible();
	});

	it('prints the message as plain text, never as a link or markup', async () => {
		await setup({ ...base, message: 'See https://example.com and <b>this</b>\nsecond line' });

		const message = testPage.getByText('See https://example.com', { exact: false });
		await expect.element(message).toBeVisible();
		expect(testPage.getByRole('link', { name: /example\.com/ }).elements()).toHaveLength(0);
		expect(message.element().getHTML()).not.toContain('<b>');
		expect(getComputedStyle(message.element()).whiteSpace).toBe('pre-wrap');
	});

	it('says before the press that dismissing deletes the details at once', async () => {
		await setup();

		await expect
			.element(testPage.getByText('Dismissing deletes the name, email, phone and message now.', { exact: false }))
			.toBeVisible();
	});

	it('hands the name over whole, with the request, to intake', async () => {
		await setup();

		const add = testPage.getByRole('link', { name: 'Add as a Client' });
		await expect.element(add).toHaveAttribute('href', `/practices/${practiceId}/clients/new`);
		add.element().addEventListener('click', (event) => event.preventDefault(), { once: true });
		await add.click();

		expect(takeIntakeHandoff(practiceId)).toEqual({
			name: base.name,
			dateOfBirth: '',
			email: base.email,
			phone: base.phone
		});
		expect(takeIntakeRequest(practiceId)).toBe(requestId);
	});

	it('asks for a reason before dismissing, in an error summary', async () => {
		await setup();

		await testPage.getByRole('button', { name: 'Dismiss request' }).click();

		await expect.element(testPage.getByRole('link', { name: 'Choose why you are dismissing this request' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(`${path}/dismiss`, expect.anything());
	});

	it('dismisses with the chosen reason and returns to the inbox', async () => {
		await setup();

		await testPage.getByRole('radio', { name: 'Not going ahead' }).click();
		await testPage.getByRole('button', { name: 'Dismiss request' }).click();

		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalled());
		expect(apiFetchWithSession).toHaveBeenCalledWith(
			`${path}/dismiss`,
			expect.objectContaining({ method: 'POST', body: JSON.stringify({ reason: 'not_going_ahead' }) })
		);
		expect(gotoWithOutcome).toHaveBeenCalledWith(
			`/practices/${practiceId}/consultation-requests`,
			'Request dismissed. Its details are deleted.'
		);
	});

	it('shows a refusal from the BFF in the error summary', async () => {
		apiFetchWithSession.mockImplementation((url: string) =>
			Promise.resolve(
				url === path
					? jsonResponse(base)
					: Response.json({ error: { message: 'This request has already been decided' } }, { status: 409 })
			)
		);
		await render(Page, {});
		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();

		await testPage.getByRole('radio', { name: 'Duplicate', exact: false }).click();
		await testPage.getByRole('button', { name: 'Dismiss request' }).click();

		await expect.element(testPage.getByText('already been decided', { exact: false })).toBeVisible();
	});
});

describe('a decided Consultation Request', () => {
	const decided = { receivedAt: base.receivedAt, requestId, decidedAt: '2026-12-03T15:00:00Z', decidedByName: 'Renata Alvarez' };

	it('says who added it and when, keeps the message, and links the Client', async () => {
		await setup({ ...decided, state: 'added', message: 'Due in March', clientId: 'client-9', clientName: 'Dana Whitfield' });

		await expect.element(testPage.getByText('Added as a Client by Renata Alvarez on Dec 3, 2026', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Due in March')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: "Open the Client's record" }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/client-9`);
		expect(testPage.getByRole('button', { name: 'Dismiss request' }).elements()).toHaveLength(0);
	});

	it('says who dismissed it, when and why, and holds no details', async () => {
		await setup({ ...decided, state: 'dismissed', dismissalReason: 'duplicate' });

		await expect.element(testPage.getByText('Dismissed by Renata Alvarez', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Already asked, or a duplicate')).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Add as a Client' }).elements()).toHaveLength(0);
	});

	it('says DoulaCloud deleted an expired one', async () => {
		await setup({ ...decided, state: 'expired', decidedByName: 'DoulaCloud' });

		await expect.element(testPage.getByText('Deleted by DoulaCloud', { exact: false })).toBeVisible();
	});
});

describe('an unreadable Consultation Request', () => {
	it('says so rather than drawing a page', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ error: { message: 'Not found' } }, 404));
		await render(Page, {});

		await expect.element(testPage.getByText('Not found', { exact: false })).toBeVisible();
	});
});
