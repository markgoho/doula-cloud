import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { noteWrite } from '#lib/heldReads.svelte.js';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { componentOf } from '#testing/componentOf.js';
import { messagesPath, messagesScreen, threadMessage, threadResponse } from '#testing/messagesSection.js';
import { settle } from '#testing/sectionCalls.js';
import { loadFailure } from '#testing/sectionPane.js';
import { EngagementFacts } from './engagementFacts.svelte.js';
import MessagesPaneComponent from './MessagesPane.svelte';
import type { Properties } from './MessagesPane.types.js';
import { MessagesSection } from './messagesSection.svelte.js';
import { detail } from './page.fixture.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const MessagesPane = componentOf<Properties>(MessagesPaneComponent);

const inviteControl = createRawSnippet(() => ({ render: () => '<button type="button">Invite beside the reason</button>' }));
const inviteRefusal = createRawSnippet(() => ({ render: () => '<span></span>' }));
const inviteResult = createRawSnippet(() => ({ render: () => '<span></span>' }));

const blockedAddress = createRawSnippet(() => ({ render: () => '<p>Email address blocked</p>' }));

const reachable: Properties['invite'] = {
	signIn: { state: 'signedIn', offer: 'none' },
	label: 'Invite Camille to sign in',
	send: () => {}
};
const never: Properties['invite'] = {
	...reachable,
	signIn: { state: 'neverInvited', offer: 'new' },
	block: 'Camille Boyd has not set up Client sign-in yet.'
};

interface SetupOptions {
	thread?: ReturnType<typeof threadMessage>[];
	invite?: Properties['invite'];
	isLoaded?: boolean;
}

async function setup({ thread = [threadMessage(1)], invite = reachable, isLoaded = true }: SetupOptions = {}) {
	const stored = { isDown: false };
	apiFetchWithSession.mockImplementation(() =>
		Promise.resolve(stored.isDown ? jsonResponse('the Messages are down', 500) : threadResponse(thread))
	);
	const facts = new EngagementFacts(
		() => detail,
		() => Promise.resolve(detail)
	);
	const section = new MessagesSection(messagesScreen({ facts }));
	if (isLoaded) await section.load();
	await page.viewport(1280, 900);
	await draw(section, invite);
	return { section, stored, facts };
}

async function draw(section: MessagesSection, invite: Properties['invite'] = reachable) {
	await render(MessagesPane, {
		section,
		timeZone: 'America/New_York',
		clientName: 'Camille Boyd',
		invite,
		inviteControl,
		inviteRefusal,
		inviteResult,
		blockedAddress,
		loadFailure
	});
}

const field = () => page.getByRole('textbox', { name: 'Message Camille' });

beforeEach(() => {
	apiFetchWithSession.mockReset();
	noteWrite(`${messagesPath}/between-cases`);
});

describe('the Messages pane', () => {
	it('says it is loading until the first read settles', async () => {
		await setup({ isLoaded: false });

		await expect.element(page.getByRole('status', { name: 'Loading the Messages' })).toBeVisible();
	});

	it('draws the newest Message and a reply field', async () => {
		await setup({ thread: [threadMessage(1, { body: 'Thursday works. See you at 2.' })] });

		await expect.element(page.getByText('Thursday works. See you at 2.')).toBeVisible();
		await expect.element(field()).toBeVisible();
	});

	it('offers to read again when there is no thread', async () => {
		const { section, stored } = await setup({ isLoaded: false });
		stored.isDown = true;
		await section.load();

		await page.getByRole('button', { name: 'Could not load the Messages' }).click();

		await expect.poll(() => apiFetchWithSession.mock.calls.length).toBe(2);
		expect(field().elements()).toHaveLength(0);
	});

	it('keeps the thread and what is typed when a later read fails, and reads again', async () => {
		const { section, stored } = await setup();
		await field().fill('Not sent yet');
		stored.isDown = true;

		await section.load();

		await expect
			.element(page.getByText('The Messages may be out of date. They could not be refreshed.'))
			.toBeVisible();
		await expect.element(field()).toHaveValue('Not sent yet');
		await expect.element(page.getByText('Thread message 1')).toBeVisible();

		stored.isDown = false;
		await page.getByRole('button', { name: 'Try again' }).click();

		await expect.poll(() => page.getByText(/may be out of date/).elements()).toHaveLength(0);
		await expect.element(field()).toHaveValue('Not sent yet');
	});

	it('keeps what is typed through a read behind a held thread, drawn once the field is left', async () => {
		const { section, facts } = await setup();
		const fresh = Promise.withResolvers<Response>();
		apiFetchWithSession.mockImplementation(() => fresh.promise);
		const returning = new MessagesSection(messagesScreen({ facts }));
		await returning.load();
		cleanup();
		await draw(returning);
		await field().fill('Not sent yet');

		fresh.resolve(threadResponse([threadMessage(1), threadMessage(2)]));
		await settle();
		await expect.element(field()).toHaveValue('Not sent yet');
		expect(page.getByText('Thread message 2').elements()).toHaveLength(0);
		field().element().blur();

		await expect.element(page.getByText('Thread message 2')).toBeVisible();
		await expect.element(field()).toHaveValue('Not sent yet');
		expect(section.messages).toHaveLength(1);
	});

	it('offers the invite for a Client never invited who has written nothing', async () => {
		const send = vi.fn();
		await setup({ thread: [], invite: { ...never, send } });

		await expect
			.element(page.getByText('No Messages yet. Camille Boyd has not set up Client sign-in yet.'))
			.toBeVisible();
		await page.getByRole('button', { name: 'Invite Camille to sign in' }).click();
		expect(send).toHaveBeenCalledOnce();
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
	});

	it('says why beside the invite when the Client has written and never been invited', async () => {
		await setup({ invite: never });

		await expect.element(page.getByText('Camille Boyd has not set up Client sign-in yet.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Invite beside the reason' })).toBeVisible();
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
	});

	it('says the address is blocked beside the reason, with no invite', async () => {
		await setup({ invite: { ...never, signIn: { state: 'blocked', offer: 'none' } } });

		await expect.element(page.getByText('Email address blocked')).toBeVisible();
		expect(page.getByRole('button', { name: /invite/i }).elements()).toHaveLength(0);
	});
});
