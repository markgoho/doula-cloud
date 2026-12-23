import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { jsonResponse } from '#lib/testResponse.js';
import type { SharedWith } from '#lib/sharedCare.js';
import { toPageState } from '../../../../../routeFixture.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { pageState } from '#testing/routePage.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { fixture, person, waiting } from './page.fixture.js';
import Page from './+page.svelte';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const alex: SharedWith = { ...person, name: 'Alex Rivera', email: 'alex@example.test' };
const invited: SharedWith = { ...waiting, name: alex.name, email: alex.email };

interface SetupOptions {
	/**
	What each read answers in turn; the last one answers every read after it.
	*/
	reads?: (SharedWith | undefined)[];
	/**
	What the one write answers.
	*/
	write?: Response | Error;
	offersBirthPlan?: boolean;
}

async function setup({ reads = [undefined], write = jsonResponse({}), offersBirthPlan = true }: SetupOptions = {}) {
	Object.assign(pageState, toPageState(fixture));
	pageState.data = { ...pageState.data, offersBirthPlan };
	const left = [...reads];
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => {
		if (init?.method) return write instanceof Error ? Promise.reject(write) : Promise.resolve(write);
		const answer = left.length > 1 ? left.shift() : left[0];
		return Promise.resolve(jsonResponse({ person: answer }));
	});
	await render(Page);
}

const writes = () => sentRequests(apiFetchWithSession).filter(([, init]) => init?.method);
const messagesSwitch = () => page.getByRole('switch', { name: 'Can read all messages and send new ones' });

async function fillInvite() {
	await page.getByLabelText('Name').fill('Alex Rivera');
	await page.getByLabelText('Email address').fill('alex@example.test');
}

describe('Share your care, before anybody is invited', () => {
	it('says what the person sees, what stays private and what the doula sees, before anything is sent', async () => {
		await setup();

		await expect.element(page.getByText('Your visits, your doula and your birth plan')).toBeVisible();
		await expect.element(page.getByText('Your contract, your invoices and your payments')).toBeVisible();
		await expect.element(page.getByText('The name of this person')).toBeVisible();
		expect(writes()).toHaveLength(0);
	});

	it('names no birth plan where the portal offers none (ADR-0015)', async () => {
		await setup({ offersBirthPlan: false });

		await expect.element(page.getByText('Your visits and your doula')).toBeVisible();
		expect(page.getByText(/birth plan/i).elements()).toHaveLength(0);
	});

	it('shares no messages unless the box is ticked', async () => {
		await setup({ write: jsonResponse({ person: invited }) });
		await fillInvite();

		await page.getByRole('button', { name: 'Send invite' }).click();

		const status = page.getByRole('status').filter({ hasText: 'Invite sent to alex@example.test' });
		await expect.element(status).toBeVisible();
		await expect.element(status).toHaveFocus();
		await expect.element(page.getByText('Invite sent', { exact: true })).toBeVisible();
		const [[path, init]] = writes() as [[string, RequestInit]];
		expect(path).toBe('/api/portal/engagements/engagement-1/support-person');
		expect(init.method).toBe('POST');
		expect(sentJson(init)).toEqual({ name: 'Alex Rivera', email: 'alex@example.test', seesMessages: false });
	});

	it('shares messages when the box is ticked', async () => {
		await setup({ write: jsonResponse({ person: invited }) });
		await fillInvite();
		await page.getByRole('checkbox', { name: 'Can read all messages and send new ones' }).click();

		await page.getByRole('button', { name: 'Send invite' }).click();

		await expect.poll(() => writes().length).toBe(1);
		expect(sentJson(writes()[0]![1])).toMatchObject({ seesMessages: true });
	});

	it('puts a refused address on its own field and keeps what was typed', async () => {
		await setup({ write: jsonResponse({ code: 'INVALID_ARGUMENT', message: 'Check the form', details: { email: 'Enter an email address that is not your own' } }, 400) });
		await fillInvite();

		await page.getByRole('button', { name: 'Send invite' }).click();

		await expect.element(page.getByRole('link', { name: 'Enter an email address that is not your own' })).toHaveAttribute('href', '#share-email');
		await expect.element(page.getByLabelText('Email address')).toHaveValue('alex@example.test');
		await expect.element(page.getByLabelText('Email address')).toHaveAttribute('aria-invalid', 'true');
	});

	it('draws who has access when a refusal says someone already does', async () => {
		await setup({ reads: [undefined, alex], write: jsonResponse({ code: 'CONFLICT', message: 'Someone can already see your care' }, 409) });
		await fillInvite();

		await page.getByRole('button', { name: 'Send invite' }).click();

		await expect.element(page.getByText('Someone can already see your care')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Remove Alex' })).toBeVisible();
	});
});

describe('Share your care, with an invite out', () => {
	it('shows who was invited and until when', async () => {
		await setup({ reads: [invited] });

		await expect.element(page.getByText('alex@example.test')).toBeVisible();
		await expect.element(page.getByText('Expires')).toBeVisible();
		await expect.element(messagesSwitch()).not.toBeChecked();
	});

	it('says when the email did not arrive, and offers a new invite with the answers in it', async () => {
		await setup({ reads: [{ ...invited, state: 'expired', undelivered: true }], write: jsonResponse({ person: invited }) });

		await expect.element(page.getByText('Invite expired')).toBeVisible();
		await expect.element(page.getByText(/The invite email did not arrive/)).toBeVisible();
		await page.getByRole('button', { name: 'Send a new invite' }).click();

		await expect.element(page.getByLabelText('Name')).toHaveFocus();
		await expect.element(page.getByLabelText('Email address')).toHaveValue('alex@example.test');
		await page.getByRole('button', { name: 'Send invite' }).click();
		await expect.element(page.getByText('Invite sent to alex@example.test')).toBeVisible();
	});

	it('goes back to the invite on Cancel, with focus on the control that opened the form', async () => {
		await setup({ reads: [invited] });

		await page.getByRole('button', { name: 'Send a new invite' }).click();
		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(page.getByRole('button', { name: 'Send a new invite' })).toHaveFocus();
		expect(writes()).toHaveLength(0);
	});

	it('says the invite stops working before it is removed', async () => {
		await setup({ reads: [invited] });

		await page.getByRole('button', { name: 'Remove Alex' }).click();

		await expect.element(page.getByRole('dialog').getByText('The invite stops working.')).toBeVisible();
	});
});

describe('Share your care, with someone in', () => {
	it('takes messages back at once and says so', async () => {
		await setup({ reads: [alex], write: jsonResponse({ person: { ...alex, seesMessages: false } }) });
		await expect.element(page.getByText('Can see your care')).toBeVisible();
		expect(page.getByRole('button', { name: 'Send a new invite' }).elements()).toHaveLength(0);

		await messagesSwitch().click();

		await expect.element(page.getByText('Messages no longer shared with Alex')).toBeVisible();
		await expect.element(messagesSwitch()).not.toBeChecked();
		await expect.element(messagesSwitch()).toHaveFocus();
		const [, init] = writes()[0]!;
		expect(init?.method).toBe('PUT');
		expect(sentJson(init)).toEqual({ seesMessages: false });
	});

	it('shares messages later', async () => {
		await setup({ reads: [{ ...alex, seesMessages: false }], write: jsonResponse({ person: alex }) });

		await messagesSwitch().click();

		await expect.element(page.getByText('Messages shared with Alex')).toBeVisible();
		await expect.element(messagesSwitch()).toBeChecked();
	});

	it('puts the switch back when the change did not save', async () => {
		await setup({ reads: [alex], write: new Error('offline') });

		await messagesSwitch().click();

		await expect.element(page.getByText(/We could not reach the service/)).toBeVisible();
		await expect.element(messagesSwitch()).toBeChecked();
	});

	it('draws the invite form when the person was already removed elsewhere', async () => {
		await setup({ reads: [alex, undefined], write: jsonResponse({ code: 'NOT_FOUND', message: 'Nobody can see your care' }, 404) });

		await messagesSwitch().click();

		await expect.element(page.getByText('Nobody can see your care')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Send invite' })).toBeVisible();
	});

	it('removes the person after asking, and says so where focus is', async () => {
		await setup({ reads: [alex], write: jsonResponse('', 204) });

		await page.getByRole('button', { name: 'Remove Alex' }).click();
		const dialog = page.getByRole('dialog', { name: 'Remove Alex' });
		await expect.element(dialog.getByText('Alex can no longer see your care.')).toBeVisible();
		expect(writes()).toHaveLength(0);
		await dialog.getByRole('button', { name: 'Remove Alex' }).click();

		const status = page.getByRole('status').filter({ hasText: 'Alex Rivera removed' });
		await expect.element(status).toHaveFocus();
		await expect.element(page.getByRole('button', { name: 'Send invite' })).toBeVisible();
		expect(writes()[0]![1]?.method).toBe('DELETE');
	});

	it('keeps the question open when the removal did not go through', async () => {
		await setup({ reads: [alex], write: new Error('offline') });

		await page.getByRole('button', { name: 'Remove Alex' }).click();
		const dialog = page.getByRole('dialog', { name: 'Remove Alex' });
		await dialog.getByRole('button', { name: 'Remove Alex' }).click();

		await expect.element(dialog.getByText(/We could not reach the service/)).toBeVisible();
	});
});

it('says the page could not be read', async () => {
	Object.assign(pageState, toPageState(fixture));
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockResolvedValue(jsonResponse({ code: 'INTERNAL', message: 'Something broke' }, 500));
	await render(Page);

	await expect.element(page.getByText('Something broke')).toBeVisible();
});
