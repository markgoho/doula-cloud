import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import type { Message } from '#lib/components/organisms/MessageThread.types.js';
import { jsonResponse } from '#lib/testResponse.js';
import { toPageState } from '../../../../../routeFixture.js';
import { fixture } from './page.fixture.js';
import Messages from './+page.svelte';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { defined } from '#testing/defined.js';
if (!customElements.get('center-l')) registerLayoutPrimitives();

const push = vi.hoisted(() => ({ land: () => {} }));

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('#lib/pushRefresh.js', () => ({
	subscribeToThreadPushMessages: (_engagementId: string, onMatch: () => void) => {
		push.land = onMatch;
		return vi.fn();
	}
}));

const said = (number: number, extra: Partial<Message> = {}): Message => ({
	messageId: `message-${number}`,
	senderType: 'staff',
	senderId: 'staff-1',
	senderName: 'Priya Raman',
	body: `Thread message ${number}`,
	createdAt: `2026-08-0${number}T10:00:00Z`,
	...extra
});

const newestFirst = (...items: Message[]) => items.toReversed();

const image = new Blob(['png'], { type: 'image/png' });

async function setup() {
	Object.assign(pageState, toPageState(fixture));
	const reads = { first: newestFirst(said(3), said(4)), releaseOlder: () => {} };
	apiFetchWithSession.mockImplementation((path: string) => {
		if (path.endsWith('/attachment')) return Promise.resolve(new Response(image));
		if (!path.includes('cursor=')) {
			const oldest = defined(reads.first.at(-1)).messageId;
			const newest = jsonResponse({ items: reads.first, hasMore: true, nextCursor: `before-${oldest}` });
			return Promise.resolve(newest);
		}
		const older = jsonResponse({ items: newestFirst(said(1), said(2)), hasMore: false });
		return new Promise<Response>((resolve) => {
			reads.releaseOlder = () => resolve(older);
		});
	});
	await render(Messages);
	await expect.element(page.getByText('Thread message 4')).toBeVisible();
	return reads;
}

const shown = () => page.getByText(/^Thread message \d$/).elements().map((element) => element.textContent);

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('The Client-portal thread between a push and an older page (#1123)', () => {
	it('puts the older page ahead of the rows, and focuses the first Message it brought', async () => {
		const reads = await setup();

		await page.getByRole('button', { name: 'Load older messages' }).click();
		reads.releaseOlder();

		await expect.element(page.getByText('Thread message 1')).toBeVisible();
		expect(shown()).toEqual(['Thread message 1', 'Thread message 2', 'Thread message 3', 'Thread message 4']);
		await expect.poll(() => document.activeElement?.textContent).toContain('Thread message 1');
	});

	it('drops the older page a push made stale, keeps the draft, and draws the new attachment', async () => {
		const reads = await setup();
		await page.getByLabelText('Message').fill('Not sent yet');
		await page.getByRole('button', { name: 'Load older messages' }).click();
		reads.first = newestFirst(said(4), said(5, { attachmentFilename: 'scan.png', attachmentContentType: 'image/png' }));

		push.land();
		await expect.element(page.getByText('Thread message 5')).toBeVisible();
		reads.releaseOlder();

		await expect.element(page.getByRole('img', { name: 'scan.png' })).toHaveAttribute('src', expect.stringMatching(/^blob:/));
		await expect.element(page.getByRole('button', { name: 'Load older messages' })).toBeEnabled();
		expect(shown()).toEqual(['Thread message 4', 'Thread message 5']);
		await expect.element(page.getByLabelText('Message')).toHaveValue('Not sent yet');
	});
});
