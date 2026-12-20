import { defined } from '#testing/defined.js';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { forgetHeldReads, heldReadState, holdScope } from '#lib/heldReads.svelte.js';
import { jsonResponse } from '#lib/testResponse.js';
import { pageState, type ApiFetchWithSession } from '#testing/routePage.js';
import { toPageState } from '../../../../routeFixture.js';
import { contract, fixture as contractFixture } from './contract/page.fixture.js';
import { fixture as messagesFixture } from './messages/page.fixture.js';
import Contract from './contract/+page.svelte';
import Messages from './messages/+page.svelte';

/*
 * What the portal holds in memory for a page already visited (#3610,
 * ADR-0078): the first frame of a return, who it may be drawn for, and what
 * a save or a refresh does to it. The Contract and Messages stand for the
 * rest: every portal page holds through the same `PageRead`.
 */
// jscpd:ignore-start -- the import and mock preamble that specs of this kind share
vi.mock('$app/state', () => import('#testing/routePage.js'));
const apiFetchWithSession = vi.hoisted(() => vi.fn<ApiFetchWithSession>());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));
if (!customElements.get('center-l')) registerLayoutPrimitives();
// jscpd:ignore-end

type Answer = { resolve: (response: Response) => void };

/**
 * A read that answers when the spec says, so a return visit can be looked at
 * while its refresh is still running.
 */
function slowReads() {
	const answers: Answer[] = [];
	apiFetchWithSession.mockImplementation((_path: string, init?: RequestInit) => {
		if (init?.method === 'POST') return Promise.resolve(jsonResponse({ ...contract, status: 'signed' }, 200));
		return new Promise<Response>((resolve) => {
			answers.push({ resolve });
		});
	});
	return answers;
}

const sent = { ...contract, status: 'sent' };
const SENT_LABEL = 'Ready for your signature';

function reads(path: string) {
	return apiFetchWithSession.mock.calls.filter(([called, init]) => called === path && init?.method === undefined);
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	forgetHeldReads();
	Object.assign(pageState, toPageState(contractFixture));
	holdScope('portal engagement-1');
});

async function visit() {
	const answers = slowReads();
	const view = await render(Contract);
	await vi.waitFor(() => expect(answers).toHaveLength(1));
	return { view, answers };
}

async function visitAndLeave() {
	const { view, answers } = await visit();
	defined(answers[0]).resolve(jsonResponse(sent, 200));
	await expect.element(page.getByText(SENT_LABEL)).toBeVisible();
	await view.unmount();
}

describe('a portal page already visited', () => {
	it('draws what it last read in its first frame, with no sign a refresh is running', async () => {
		await visitAndLeave();

		const { answers } = await visit();

		await expect.element(page.getByText(SENT_LABEL)).toBeVisible();
		expect(page.getByText(/loading|refreshing|out of date/i).elements()).toHaveLength(0);
		expect(answers).toHaveLength(1);
	});

	it('draws the new answer when the refresh lands, and the next return draws that', async () => {
		await visitAndLeave();
		const second = await visit();

		defined(second.answers[0]).resolve(jsonResponse({ ...sent, status: 'voided' }, 200));
		await expect.element(page.getByText('No longer active')).toBeVisible();
		await second.view.unmount();

		const third = await visit();
		await expect.element(page.getByText('No longer active')).toBeVisible();
		expect(page.getByText(SENT_LABEL).elements()).toHaveLength(0);
		expect(third.answers).toHaveLength(1);
	});

	it('does not bring back what the service has answered without', async () => {
		await visitAndLeave();
		const second = await visit();
		defined(second.answers[0]).resolve(jsonResponse({ ...sent, status: 'signed', hasSignedPdf: false }, 200));
		await expect.element(page.getByText('Signed', { exact: true })).toBeVisible();
		await second.view.unmount();

		await visit();

		expect(page.getByText(SENT_LABEL).elements()).toHaveLength(0);
	});

	it('draws what a signature made, not the state from before it', async () => {
		await visitAndLeave();
		const second = await visit();
		defined(second.answers[0]).resolve(jsonResponse(sent, 200));
		await expect.element(page.getByText(SENT_LABEL)).toBeVisible();
		await page.getByRole('button', { name: 'I agree to sign electronically, continue' }).click();
		await page.getByLabelText('Full legal name').fill('Persephone Ochieng-Whitfield');
		await page.getByLabelText('I have read this contract and I am signing it electronically').click();
		await page.getByRole('button', { name: 'Sign', exact: true }).click();
		await expect.element(page.getByText('Signed', { exact: true })).toBeVisible();
		await second.view.unmount();

		await visit();

		await expect.element(page.getByText('Signed', { exact: true })).toBeVisible();
		expect(page.getByText(SENT_LABEL).elements()).toHaveLength(0);
	});

	it('says the page may be out of date when a refresh fails, and keeps the page', async () => {
		await visitAndLeave();
		const second = await visit();

		defined(second.answers[0]).resolve(jsonResponse({ message: 'down' }, 500));

		await vi.waitFor(() => expect(heldReadState.isOutOfDate).toBe(true));
		await expect.element(page.getByText(SENT_LABEL)).toBeVisible();
	});

	it('clears the page when the refresh is refused', async () => {
		await visitAndLeave();
		const second = await visit();

		defined(second.answers[0]).resolve(jsonResponse({ message: 'No access' }, 403));

		await expect.element(page.getByText(SENT_LABEL)).not.toBeInTheDocument();
		expect(heldReadState.isOutOfDate).toBe(false);
	});
});

describe('who a held portal page may be drawn for', () => {
	it('draws nothing held for one Practice under another', async () => {
		await visitAndLeave();
		holdScope('portal engagement-2');

		await visit();

		expect(page.getByText(SENT_LABEL).elements()).toHaveLength(0);
	});

	it('draws nothing held for one account under another account of the same person', async () => {
		await visitAndLeave();
		holdScope('portal engagement-3');

		await visit();

		expect(page.getByText(SENT_LABEL).elements()).toHaveLength(0);
	});

	it('draws nothing after sign-out', async () => {
		await visitAndLeave();
		forgetHeldReads();

		await visit();

		expect(page.getByText(SENT_LABEL).elements()).toHaveLength(0);
	});
});

const thread = (...bodies: string[]) =>
	jsonResponse(
		{
			items: bodies.map((body, index) => ({
				messageId: `message-${index}`,
				senderType: 'staff',
				senderId: 'staff-1',
				senderName: 'Anne-Marie',
				body,
				createdAt: `2026-08-0${index + 1}T10:00:00Z`
			})),
			hasMore: false
		},
		200
	);

async function visitMessages(first: Response) {
	const answers = slowReads();
	const view = await render(Messages);
	await vi.waitFor(() => expect(answers).toHaveLength(1));
	defined(answers[0]).resolve(first);
	return { view, answers };
}


describe('the Messages of a return visit', () => {
	beforeEach(() => {
		Object.assign(pageState, toPageState(messagesFixture));
	});

	it('reads the thread again on a return, so the service still sees it opened', async () => {
		const first = await visitMessages(thread('Hello'));
		await expect.element(page.getByText('Hello')).toBeVisible();
		await first.view.unmount();

		const second = await visitMessages(thread('Hello'));

		await expect.element(page.getByText('Hello')).toBeVisible();
		expect(second.answers).toHaveLength(1);
		expect(reads('/api/portal/engagements/engagement-1/messages')).toHaveLength(2);
	});

	it('draws the held thread at once', async () => {
		const first = await visitMessages(thread('Hello'));
		await expect.element(page.getByText('Hello')).toBeVisible();
		await first.view.unmount();

		slowReads();
		await render(Messages);

		await expect.element(page.getByText('Hello')).toBeVisible();
	});

	it('does not overwrite a message being typed when the refresh lands behind it', async () => {
		const first = await visitMessages(thread('Hello'));
		await expect.element(page.getByText('Hello')).toBeVisible();
		await first.view.unmount();
		const second = slowReads();
		await render(Messages);
		await expect.element(page.getByText('Hello')).toBeVisible();
		await page.getByLabelText('Message').fill('Half a thought');

		defined(second[0]).resolve(thread('Hello', 'A new reply'));

		await vi.waitFor(() => expect(heldReadState.isOutOfDate).toBe(false));
		await expect.element(page.getByLabelText('Message')).toHaveValue('Half a thought');
	});
});
