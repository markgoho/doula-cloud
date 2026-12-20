import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { jsonResponse } from '#lib/testResponse.js';
import { toApiResponder, toPageState } from '../../routeFixture.js';
import { fixture as engagementFixture } from './engagements/[engagementId]/page.fixture.js';
import { pageState } from '#testing/routePage.js';
import CoverGap from './CoverGap.svelte';
import MessagesPanel from './MessagesPanel.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';
if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState({ ...engagementFixture, url: 'https://example.test/practices/practice-1' }));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const respond = toApiResponder(engagementFixture);
const nothingYet = () => new Promise<Response>(() => {});

const reply = {
	messageId: 'm-1',
	senderType: 'client',
	senderId: 'client-1',
	senderName: 'Anne-Marie',
	body: 'Are you free on Thursday?',
	createdAt: '2026-08-10T14:00:00Z'
};

function panel(engagementId: string) {
	return {
		practiceId: 'practice-1',
		engagementId,
		firstName: 'Anne-Marie',
		timeZone: 'America/New_York',
		allMessagesHref: '#messages',
		onReplied: vi.fn()
	};
}

async function readMessagesOnce() {
	apiFetchWithSession.mockImplementation(async () => jsonResponse({ items: [reply], hasMore: false }));
	const first = await render(MessagesPanel, panel('engagement-1'));
	await expect.element(testPage.getByText('Are you free on Thursday?')).toBeVisible();
	await first.unmount();
}

describe('the Overview panel on a return visit (#3611)', () => {
	it('draws the Messages it last read in the first frame, and reads them again behind', async () => {
		await readMessagesOnce();
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation(nothingYet);

		await render(MessagesPanel, panel('engagement-1'));

		expect(testPage.getByText('Are you free on Thursday?').elements()).toHaveLength(1);
		expect(testPage.getByRole('status', { name: 'Loading the Messages' }).elements()).toHaveLength(0);
		expect(apiFetchWithSession).toHaveBeenCalledWith(expect.stringContaining('/messages'));
	});

	it('keeps one Client\'s Messages from being drawn under another Client\'s name', async () => {
		await readMessagesOnce();
		apiFetchWithSession.mockImplementation(nothingYet);

		await render(MessagesPanel, panel('engagement-2'));

		expect(testPage.getByText('Are you free on Thursday?').elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('status', { name: 'Loading the Messages' })).toBeVisible();
	});

	it('keeps what it had when the refresh fails', async () => {
		await readMessagesOnce();
		apiFetchWithSession.mockImplementation(async () => jsonResponse('down', 500));

		await render(MessagesPanel, panel('engagement-1'));
		await new Promise((done) => { setTimeout(done, 50); });

		await expect.element(testPage.getByText('Are you free on Thursday?')).toBeVisible();
	});

	it('draws who is on call in the first frame of a return, with no skeleton', async () => {
		apiFetchWithSession.mockImplementation((path: string) => respond(path));
		const properties = {
			session: { timezone: 'America/New_York' } as never,
			practiceId: 'practice-1',
			engagementId: 'engagement-1',
			clientName: 'Anne-Marie',
			onDone: vi.fn()
		};
		const first = await render(CoverGap, properties);
		await vi.waitFor(() => expect(testPage.getByRole('status', { name: 'Loading who is on call' }).elements()).toHaveLength(0));
		await first.unmount();
		apiFetchWithSession.mockImplementation(nothingYet);

		await render(CoverGap, properties);

		expect(testPage.getByRole('status', { name: 'Loading who is on call' }).elements()).toHaveLength(0);
	});
});
