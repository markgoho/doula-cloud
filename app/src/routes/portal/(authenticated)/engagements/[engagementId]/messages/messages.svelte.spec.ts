import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { jsonResponse } from '#lib/testResponse.js';
import { toApiResponder, toPageState } from '../../../../../routeFixture.js';
import { fixture, urgentCall } from './page.fixture.js';
import Messages from './+page.svelte';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * #2210: what the Client's thread says after Send. The page and its
 * reads come from the route's own fixture, installed the way
 * `route-continuum.svelte.spec.ts` installs them.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const sent = {
	messageId: 'message-3',
	senderType: 'client',
	senderId: 'client-1',
	senderName: 'Persephone Ochieng-Whitfield',
	body: 'Did that go through?',
	createdAt: '2026-08-03T23:00:00Z'
};

interface SetupOptions {
	practiceName?: string;
	/**
	Whether the Practice set a number for urgent calls.
	*/
	hasUrgentCall?: boolean;
	/**
	Whether the reader is a person the Client shares the care with.
	*/
	isSupportPerson?: boolean;
	/**
	 * What a POST does: answers with the stored Message, or rejects as a
	 * dropped connection does.
	 */
	post?: 'stored' | 'unreachable';
}

async function setupMessages({ practiceName, hasUrgentCall = false, isSupportPerson = false, post = 'stored' }: SetupOptions = {}) {
	Object.assign(pageState, toPageState(fixture));
	if (!hasUrgentCall) pageState.data = { ...pageState.data, urgentCallPhone: undefined, urgentCallLine: undefined };
	if (isSupportPerson) pageState.data = { ...pageState.data, supportAccess: { id: 'support-1', seesMessages: true } };
	if (practiceName !== undefined) pageState.data = { ...pageState.data, practiceName };
	const respond = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (init?.method !== 'POST') return respond(path);
		if (post === 'unreachable') return Promise.reject(new TypeError('Failed to fetch'));
		return Promise.resolve(jsonResponse(sent, 201));
	});
	await render(Messages);
	await page.getByLabelText('Message').fill(sent.body);
	await page.getByRole('button', { name: 'Send', exact: true }).click();
}

describe('The Client-portal message thread, after Send (#2210)', () => {
	it('says the message went to the Practice, where a reply shows, and that it is not for anything urgent', async () => {
		await setupMessages();

		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent(
				"Message sent to Riverside Doula Collective. A reply will show here. If it's urgent, call your doula."
			);
		await expect.element(page.getByText(sent.body)).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'In an emergency, call 911' })).toHaveAttribute('href', 'tel:911');
		expect(page.getByText('For anything urgent, call').elements()).toHaveLength(0);
	});

	it('names the Practice to call for a person the care is shared with', async () => {
		await setupMessages({ isSupportPerson: true });

		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent("If it's urgent, call Riverside Doula Collective.");
	});

	it('lets the number for urgent calls stand in for the warning, said once (#3933)', async () => {
		await setupMessages({ hasUrgentCall: true });

		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent(/^Message sent to Riverside Doula Collective\. A reply will show here\.$/);
		await expect
			.element(page.getByRole('link', { name: 'Call (585) 555-0142' }))
			.toHaveAttribute('href', `tel:${urgentCall.urgentCallPhone}`);
		await expect.element(page.getByText(urgentCall.urgentCallLine)).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'In an emergency, call 911' })).toHaveAttribute('href', 'tel:911');
		expect(page.getByText(/urgent/).elements()).toHaveLength(1);
	});

	it('names "your doula" when the Practice name is not known', async () => {
		await setupMessages({ practiceName: '' });

		await expect.element(page.getByRole('status')).toHaveTextContent(/^Message sent to your doula\./);
	});

	it('says the service could not be reached, keeps the draft, and says nothing was sent, with no signal', async () => {
		await setupMessages({ post: 'unreachable' });

		await expect.element(page.getByRole('alert').getByText(CONNECTION_PROBLEM)).toBeVisible();
		await expect.element(page.getByLabelText('Message')).toHaveValue(sent.body);
		expect(page.getByRole('status').elements()).toHaveLength(0);
	});
});
