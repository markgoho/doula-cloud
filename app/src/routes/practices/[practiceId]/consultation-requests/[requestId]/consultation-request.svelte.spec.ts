import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { ConsultationRequestDetail } from '#lib/consultationRequest.js';
import { takeIntakeHandoff, takeIntakeRequest } from '#lib/intakeHandoff.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { detail as base, fixture } from './page.fixture.js';
import { defined } from '#testing/defined.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

// jscpd:ignore-start -- vi.mock is hoisted per file, so each spec of a route restates the same module mocks
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));
vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
const gotoWithOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ gotoWithOutcome, takeOutcome: () => {} }));

// jscpd:ignore-end

const practiceId = defined(fixture.params['practiceId']);
const requestId = defined(fixture.params['requestId']);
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
	if (status === 200) await vi.waitFor(() => testPage.getByRole('heading', { level: 1 }).element());
}

async function openDismiss() {
	await testPage.getByRole('button', { name: 'Dismiss', exact: true }).click();
	await expect.element(testPage.getByRole('dialog', { name: 'Dismiss request' })).toBeVisible();
}

describe('a waiting Consultation Request', () => {
	it('names the person, and gives the email and phone to press', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: base.name })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: base.email })).toHaveAttribute('href', `mailto:${base.email}`);
		await expect.element(testPage.getByRole('link', { name: 'Phone: (585) 555-0147' })).toHaveAttribute('href', 'tel:+15855550147');
		await expect.element(testPage.getByText(/^Kept until Mar 1/)).toBeVisible();
	});

	it('prints the message as plain text, never as a link or markup', async () => {
		await setup({ ...base, message: 'See https://example.com and <b>this</b>\nsecond line' });

		const message = testPage.getByText('See https://example.com', { exact: false });
		await expect.element(message).toBeVisible();
		expect(testPage.getByRole('link', { name: /example\.com/ }).elements()).toHaveLength(0);
		expect(message.element().getHTML()).not.toContain('<b>');
		expect(getComputedStyle(message.element()).whiteSpace).toBe('pre-wrap');
	});

	it('says so when the person left no phone and no message', async () => {
		await setup({ ...base, phone: undefined, message: undefined });

		await expect.element(testPage.getByText('No message')).toBeVisible();
		expect(testPage.getByRole('link', { name: /Phone/ }).elements()).toHaveLength(0);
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

	it('hands no phone to intake when the person left none', async () => {
		await setup({ ...base, phone: undefined });

		const add = testPage.getByRole('link', { name: 'Add as a Client' });
		add.element().addEventListener('click', (event) => event.preventDefault(), { once: true });
		await add.click();

		expect(takeIntakeHandoff(practiceId)?.phone).toBe('');
		takeIntakeRequest(practiceId);
	});

	it('says in its own step what dismissing deletes, before the press', async () => {
		await setup();
		await openDismiss();

		await expect
			.element(testPage.getByText('The name, email, phone and message are deleted. This cannot be undone.'))
			.toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(`${path}/dismiss`, expect.anything());
	});

	it('names only what a request without a phone or message holds', async () => {
		await setup({ ...base, phone: undefined, message: undefined });
		await openDismiss();

		await expect.element(testPage.getByText('The name and email are deleted. This cannot be undone.')).toBeVisible();
	});

	it('asks for a reason before dismissing, in an error summary', async () => {
		await setup();
		await openDismiss();

		await testPage.getByRole('button', { name: 'Dismiss request' }).click();

		await expect.element(testPage.getByRole('link', { name: 'Choose why you are dismissing this request' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(`${path}/dismiss`, expect.anything());
	});

	it('closes the step on Cancel and sends nothing', async () => {
		await setup();
		await openDismiss();

		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByRole('dialog', { name: 'Dismiss request' })).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(`${path}/dismiss`, expect.anything());
	});

	it('dismisses with the chosen reason and returns to the inbox', async () => {
		await setup();
		await openDismiss();

		await testPage.getByRole('radio', { name: 'Not going ahead' }).click();
		await testPage.getByRole('button', { name: 'Dismiss request' }).click();

		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalled());
		expect(apiFetchWithSession).toHaveBeenCalledWith(
			`${path}/dismiss`,
			expect.objectContaining({ method: 'POST', body: JSON.stringify({ reason: 'not_going_ahead' }) })
		);
		expect(gotoWithOutcome).toHaveBeenCalledWith(`/practices/${practiceId}/consultation-requests`, 'Request dismissed');
	});

	it('shows a refusal from the BFF in its step', async () => {
		apiFetchWithSession.mockImplementation((url: string) =>
			Promise.resolve(
				url === path
					? jsonResponse(base)
					: Response.json({ error: { message: 'This request has already been decided' } }, { status: 409 })
			)
		);
		await render(Page, {});
		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		await openDismiss();

		await testPage.getByRole('radio', { name: 'Duplicate', exact: false }).click();
		await testPage.getByRole('button', { name: 'Dismiss request' }).click();

		await expect.element(testPage.getByRole('dialog').getByText('already been decided', { exact: false })).toBeVisible();
		expect(gotoWithOutcome).not.toHaveBeenCalled();
	});
});

describe('replying to a waiting Consultation Request', () => {
	const repliedAt = '2026-12-03T15:00:00Z';

	let current: ConsultationRequestDetail = base;
	const replied = { ...base, repliedAt, repliedByName: 'Renata Alvarez' };

	async function renderAnswering(initial: ConsultationRequestDetail, act: (url: string) => Response | undefined) {
		current = initial;
		apiFetchWithSession.mockImplementation((url: string) =>
			Promise.resolve(url === path ? jsonResponse(current) : (act(url) ?? jsonResponse({})))
		);
		await render(Page, {});
		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
	}

	it('records the reply, then says who replied and when, and offers to undo it', async () => {
		await renderAnswering(base, (url) => {
			if (url !== `${path}/reply`) return;
			current = replied;
			return jsonResponse({ requestId, repliedAt });
		});

		await testPage.getByRole('button', { name: 'Mark as replied' }).click();

		await expect.element(testPage.getByText('Replied by Renata Alvarez, Dec 3')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Remove replied mark' })).toBeVisible();
		await expect.element(testPage.getByText(/^Kept until Mar 1/)).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(`${path}/reply`, expect.objectContaining({ method: 'POST' }));
	});

	it('takes the reply back in one press', async () => {
		await renderAnswering(replied, (url) => {
			if (url !== `${path}/unreply`) return;
			current = base;
			return jsonResponse({ requestId });
		});

		await testPage.getByRole('button', { name: 'Remove replied mark' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Mark as replied' })).toBeVisible();
		expect(testPage.getByText(/^Replied by/).elements()).toHaveLength(0);
	});

	it('tells the second person who already replied, and shows the request as replied', async () => {
		const sentence = 'Renata Alvarez already marked this request as replied';
		await renderAnswering(base, () => {
			current = replied;
			return Response.json({ code: 'CONFLICT', message: sentence, details: { repliedByName: 'Renata Alvarez' } }, { status: 409 });
		});

		await testPage.getByRole('button', { name: 'Mark as replied' }).click();

		await expect.element(testPage.getByText(sentence)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Remove replied mark' })).toBeVisible();
		await expect.element(testPage.getByText('Replied by Renata Alvarez, Dec 3')).toBeVisible();
	});

	it('says a refusal that is not about a reply, and changes nothing', async () => {
		await renderAnswering(base, () => Response.json({ code: 'CONFLICT', message: 'This request was already decided' }, { status: 409 }));

		await testPage.getByRole('button', { name: 'Mark as replied' }).click();

		await expect.element(testPage.getByText('This request was already decided')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Mark as replied' })).toBeVisible();
	});

	it('still adds a replied request as a Client and dismisses it', async () => {
		await setup({ ...base, repliedAt, repliedByName: 'Renata Alvarez' });

		await expect.element(testPage.getByRole('link', { name: 'Add as a Client' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Dismiss', exact: true })).toBeVisible();
	});
});

describe('a decided Consultation Request', () => {
	const decided = { receivedAt: base.receivedAt, requestId, decidedAt: '2026-12-03T15:00:00Z', decidedByName: 'Renata Alvarez' };

	it('says who added it and when, keeps the message, and links the Client', async () => {
		await setup({ ...decided, state: 'added', message: 'Due in March', clientId: 'client-9', clientName: 'Dana Whitfield' });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Dana Whitfield' })).toBeVisible();
		await expect.element(testPage.getByText('Added as a Client', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Added by Renata Alvarez', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Due in March')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Client: Dana Whitfield' }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/client-9`);
		expect(testPage.getByRole('button', { name: 'Dismiss' }).elements()).toHaveLength(0);
		expect(testPage.getByText(/^Kept until/).elements()).toHaveLength(0);
	});

	it('says who dismissed it, when and why, and holds no details', async () => {
		await setup({ ...decided, state: 'dismissed', dismissalReason: 'duplicate' });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Consultation request' })).toBeVisible();
		await expect.element(testPage.getByText('Dismissed by Renata Alvarez', { exact: false })).toBeVisible();
		await expect.element(testPage.getByText('Already asked, or a duplicate')).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Add as a Client' }).elements()).toHaveLength(0);
		expect(testPage.getByText('No message').elements()).toHaveLength(0);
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
