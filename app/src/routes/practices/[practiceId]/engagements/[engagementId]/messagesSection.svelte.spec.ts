import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { SERVICE_PROBLEM, CONNECTION_PROBLEM } from '#lib/formErrors.js';
import type { EngagementSummary } from '#lib/engagementDetail.js';
import { noteWrite } from '#lib/heldReads.svelte.js';
import { fromDevice } from '#lib/signalState.svelte.js';
import { jsonResponse } from '#lib/testResponse.js';
import {
	fromStaff,
	messagesPath,
	messagesScreen,
	threadMessage,
	threadResponse
} from '#testing/messagesSection.js';
import { sent, settle } from '#testing/sectionCalls.js';
import { EngagementFacts } from './engagementFacts.svelte.js';
import { MessagesSection } from './messagesSection.svelte.js';
import { detail } from './page.fixture.js';

const push = vi.hoisted(() => ({ land: () => {}, stop: vi.fn() }));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/pushRefresh.js', () => ({
	subscribeToThreadPushMessages: (_engagementId: string, onMatch: () => void) => {
		push.land = onMatch;
		return push.stop;
	}
}));

type Answer = (path: string, init?: RequestInit) => Response | Promise<Response> | undefined;

const image = new Blob(['png'], { type: 'image/png' });
const scan = threadMessage(3, { attachmentFilename: 'scan.png', attachmentContentType: 'image/png' });

function setup({ thread = [threadMessage(1), fromStaff(2), threadMessage(3)], answer }: { thread?: ReturnType<typeof threadMessage>[]; answer?: Answer } = {}) {
	const stored = { thread, cursor: undefined as string | undefined };
	apiFetchWithSession.mockImplementation(async (path: string, init?: RequestInit) => {
		const overridden = await answer?.(path, init);
		if (overridden) return overridden;
		if (path.endsWith('/attachment')) return new Response(image);
		return threadResponse(stored.thread, stored.cursor);
	});
	const current: EngagementSummary = { ...detail, hasMessages: true };
	const facts = new EngagementFacts(
		() => current,
		() => Promise.resolve(current)
	);
	const changed = vi.spyOn(facts, 'changed');
	const section = new MessagesSection(messagesScreen({ facts }));
	return { section, facts, changed, stored };
}

async function loaded(options?: Parameters<typeof setup>[0]) {
	const set = setup(options);
	await set.section.load();
	apiFetchWithSession.mockClear();
	return set;
}

const bodies = (section: MessagesSection) => section.messages.map((message) => message.body);

const olderAsked = (path: string) => path.includes('cursor=');

beforeEach(() => {
	apiFetchWithSession.mockReset();
	push.stop.mockClear();
	noteWrite(`${messagesPath}/between-cases`);
});

describe('MessagesSection reads', () => {
	it('shows from the last Message a Staff member sent, and says since when the Client waits', async () => {
		const { section } = setup();
		expect(section.hasSettled).toBe(false);
		expect(section.line).toEqual({ pending: true });

		await section.load();

		expect(section.isShown).toBe(true);
		expect(section.isEmpty).toBe(false);
		expect(bodies(section)).toEqual(['Thread message 2', 'Thread message 3']);
		expect(section.hasEarlier).toBe(true);
		expect(section.line).toMatchObject({ tone: 'warning', words: expect.stringMatching(/^Since /) as string });
	});

	it('says a thread Staff wrote in last is answered', async () => {
		const { section } = await loaded({ thread: [threadMessage(1), fromStaff(2)] });

		expect(section.line).toEqual({ words: 'Answered' });
	});

	it('says there is nothing yet for an empty thread', async () => {
		const { section } = await loaded({ thread: [] });

		expect(section.isEmpty).toBe(true);
		expect(section.hasEarlier).toBe(false);
		expect(section.line).toEqual({ words: 'None yet' });
	});

	it('says why there is no thread when the first read fails', async () => {
		const { section } = setup({ answer: () => jsonResponse('the Messages are down', 500) });

		await section.load();

		expect(section.isShown).toBe(false);
		expect(section.error).toBe(SERVICE_PROBLEM);
		expect(section.isOutOfDate).toBe(false);
	});

	it('keeps the thread, marked out of date, when a later read fails, until one answers', async () => {
		let isDown = false;
		const { section } = await loaded({ answer: () => (isDown ? jsonResponse('down', 500) : undefined) });

		isDown = true;
		await section.load();

		expect(section.isShown).toBe(true);
		expect(section.isOutOfDate).toBe(true);
		expect(section.error).toBe('');
		expect(bodies(section)).toEqual(['Thread message 2', 'Thread message 3']);

		isDown = false;
		await section.load();
		expect(section.isOutOfDate).toBe(false);
	});

	it('reads the thread again when a Visit request is replied to', async () => {
		const { section, facts, stored } = await loaded();
		stored.thread = [...stored.thread, fromStaff(4)];

		await facts.changed('visitRequestReplied');

		expect(bodies(section)).toEqual(['Thread message 4']);
	});

	it('reads the thread again on a push, until released', async () => {
		const { section, stored } = await loaded();
		section.listen();
		stored.thread = [...stored.thread, threadMessage(4)];

		push.land();

		await vi.waitFor(() => expect(bodies(section)).toContain('Thread message 4'));
		section.release();
		expect(push.stop).toHaveBeenCalledOnce();
	});
});

const older = (path: string) =>
	olderAsked(path) ? threadResponse([threadMessage(1), fromStaff(2)]) : undefined;

async function paged(answer: Answer = older) {
	const set = setup({ thread: [fromStaff(3), threadMessage(4)], answer });
	set.stored.cursor = 'before-3';
	await set.section.load();
	await set.section.showEarlier();
	return set;
}

describe('MessagesSection shows earlier Messages', () => {
	it('shows the Messages already read first, then reads the older page', async () => {
		const { section } = await loaded();

		await section.showEarlier();
		expect(bodies(section)).toEqual(['Thread message 1', 'Thread message 2', 'Thread message 3']);
		expect(apiFetchWithSession).not.toHaveBeenCalled();
		expect(section.hasEarlier).toBe(false);
	});

	it('puts the older page ahead, from the cursor', async () => {
		const { section } = await paged();

		expect(apiFetchWithSession).toHaveBeenCalledWith(`${messagesPath}?cursor=before-3`);
		expect(bodies(section)).toEqual(['Thread message 1', 'Thread message 2', 'Thread message 3', 'Thread message 4']);
		expect(section.isLoadingOlder).toBe(false);
	});

	it('keeps the thread and says why when the older page cannot be read', async () => {
		const { section } = await paged((path) => (olderAsked(path) ? jsonResponse('not today', 500) : undefined));

		expect(section.threadError).toBe("We couldn't load the earlier Messages.");
		expect(bodies(section)).toEqual(['Thread message 3', 'Thread message 4']);
		expect(section.isShown).toBe(true);
	});

	it('says an older attachment could not be fetched with no signal, with the older Messages shown', async () => {
		const { section } = await paged((path) => {
			if (path.endsWith('/attachment')) return Promise.reject(new TypeError('Failed to fetch'));
			return olderAsked(path) ? threadResponse([scan]) : undefined;
		});

		expect(section.threadError).toBe(CONNECTION_PROBLEM);
		expect(section.messages).toHaveLength(3);
	});

	it('opens a thread the device answered with no picture and no failure of its own (#1931)', async () => {
		const { section } = setup({
			answer: (path) =>
				path.endsWith('/attachment')
					? Promise.reject(new TypeError('Failed to fetch'))
					: fromDevice(threadResponse([scan, threadMessage(4)]))
		});
		await section.load();

		expect(section.messages).toHaveLength(2);
		expect(section.error).toBe('');
		expect(section.threadError).toBe('');
		expect(section.attachmentPreviewURLs).toEqual({ [scan.messageId]: '' });
	});

	it('says a picture could not be fetched once the service answers the thread again (#1931)', async () => {
		const from = { device: true };
		const { section } = setup({
			answer: (path) => {
				if (path.endsWith('/attachment')) return Promise.reject(new TypeError('Failed to fetch'));
				const thread = threadResponse([scan, threadMessage(4)], 'before-3');
				return from.device ? fromDevice(thread) : thread;
			}
		});
		await section.load();
		from.device = false;
		noteWrite(`${messagesPath}/sent`);
		await section.load();
		await settle();

		await section.showEarlier();
		expect(section.threadError).toBe(CONNECTION_PROBLEM);
	});

	it('drops an older page a push made stale, showing no Message twice', async () => {
		const held = Promise.withResolvers<Response>();
		const { section, stored } = setup({
			thread: [fromStaff(3), threadMessage(4)],
			answer: (path) => (olderAsked(path) ? held.promise : undefined)
		});
		stored.cursor = 'before-3';
		await section.load();
		const earlier = section.showEarlier();
		await settle();

		stored.thread = [threadMessage(4), threadMessage(5)];
		stored.cursor = 'before-4';
		await section.load();
		held.resolve(threadResponse([threadMessage(1), fromStaff(2)]));
		await earlier;

		expect(bodies(section)).toEqual(['Thread message 4', 'Thread message 5']);
		expect(section.hasEarlier).toBe(true);
	});
});

describe('MessagesSection sends', () => {
	const created = fromStaff(4);
	const accepting: Answer = (path, init) => (init?.method === 'POST' ? jsonResponse(created, 201) : undefined);

	it('adds the stored Message to the bottom and says a Message was sent', async () => {
		const { section, changed } = await loaded({ answer: accepting });

		await section.send('Thread message 4', undefined);

		expect(sent()).toEqual([['POST', messagesPath, { body: 'Thread message 4' }]]);
		expect(bodies(section)).toEqual(['Thread message 2', 'Thread message 3', 'Thread message 4']);
		expect(changed).toHaveBeenCalledWith('messageSent');
	});

	it('does not refuse a stored Message whose preview cannot be fetched', async () => {
		const stored = { ...scan, messageId: 'message-9' };
		const { section } = await loaded({
			thread: [threadMessage(1)],
			answer: (path, init) => {
				if (path.endsWith('/attachment')) return Promise.reject(new TypeError('Failed to fetch'));
				return init?.method === 'POST' ? jsonResponse(stored, 201) : undefined;
			}
		});

		await expect(section.send('', new File(['png'], 'scan.png', { type: 'image/png' }))).resolves.toBeUndefined();

		expect(section.messages).toHaveLength(2);
	});

	it('throws a refusal and adds nothing', async () => {
		const { section, changed } = await loaded({
			answer: (_path, init) => (init?.method === 'POST' ? jsonResponse('too long', 400) : undefined)
		});

		await expect(section.send('x', undefined)).rejects.toThrow('too long');

		expect(section.messages).toHaveLength(2);
		expect(changed).not.toHaveBeenCalled();
	});

	it('sends once, adds nothing and tries no more with no signal', async () => {
		const { section } = await loaded({
			answer: (_path, init) => (init?.method === 'POST' ? Promise.reject(new TypeError('Failed to fetch')) : undefined)
		});

		await expect(section.send('x', undefined)).rejects.toThrow(TypeError);
		await settle();

		expect(sent()).toHaveLength(1);
		expect(section.messages).toHaveLength(2);
	});
});

describe('MessagesSection attachments', () => {
	it('draws a preview for an image and lets go of it on release', async () => {
		const revoke = vi.spyOn(URL, 'revokeObjectURL');
		const { section } = await loaded({ thread: [scan] });
		const url = section.attachmentPreviewURLs[scan.messageId];

		expect(url).toMatch(/^blob:/);
		section.release();
		expect(revoke).toHaveBeenCalledWith(url);
		revoke.mockRestore();
	});

	it('downloads an attachment under its own name', async () => {
		const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
		const { section } = await loaded({ thread: [scan] });

		await section.download(scan.messageId, 'scan.png');

		expect(click).toHaveBeenCalledOnce();
		expect(section.threadError).toBe('');
		click.mockRestore();
	});

	it('says why an attachment could not be downloaded', async () => {
		const { section } = await loaded({
			answer: (path) => (path.endsWith('/attachment') ? jsonResponse('the file is gone', 404) : undefined)
		});

		await section.download('message-1', 'scan.png');

		expect(section.threadError).toBe('the file is gone');
	});
});

describe('MessagesSection compose', () => {
	it('asks for the reply field once more each time', () => {
		const { section } = setup();
		expect(section.composeRequest).toBe(0);

		section.compose();
		section.compose();

		expect(section.composeRequest).toBe(2);
	});
});
