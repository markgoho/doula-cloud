import { createRawSnippet, type Snippet } from 'svelte';
import { page } from 'vitest/browser';
import '#lib/styles/app.css';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { CONNECTION_PROBLEM, RefusalError, SERVICE_PROBLEM } from '../../formErrors.js';
import {
	ATTACHMENT_ACCEPT,
	ATTACHMENT_EMPTY,
	ATTACHMENT_HINT,
	ATTACHMENT_TOO_LARGE,
	ATTACHMENT_WRONG_TYPE,
	MAX_ATTACHMENT_BYTES,
	MESSAGE_OR_FILE
} from '../../messageAttachment.js';
import { unsentState } from '../../unsentWrites.svelte.js';
import MessageThread from './MessageThread.svelte';
import type { Message } from './MessageThread.types.js';

const messages: Message[] = [
	{
		messageId: 'm1',
		senderType: 'staff',
		senderId: 's1',
		senderName: 'Ada Lovelace',
		body: 'Hello there',
		createdAt: '2026-01-01T12:00:00Z'
	},
	{
		messageId: 'm2',
		senderType: 'client',
		senderId: 'c1',
		senderName: 'Grace Hopper',
		body: 'A photo for you',
		attachmentFilename: 'photo.png',
		attachmentContentType: 'image/png',
		createdAt: '2026-01-02T12:00:00Z'
	}
];

const run: Message[] = [
	{ ...messages[0]!, messageId: 'r1', body: 'First of a run', createdAt: '2026-01-01T12:00:00Z' },
	{ ...messages[0]!, messageId: 'r2', body: 'Second of a run', createdAt: '2026-01-01T12:05:00Z' },
	{ ...messages[0]!, messageId: 'r3', senderId: 's2', senderName: 'Katherine Johnson', body: 'A colleague', createdAt: '2026-01-01T12:06:00Z' },
	{ ...messages[0]!, messageId: 'r4', senderId: 's2', senderName: 'Katherine Johnson', body: 'Next day', createdAt: '2026-01-02T12:00:00Z' }
];

interface SetupOptions {
	messages?: Message[];
	error?: string;
	hasMore?: boolean;
	isLoadingOlder?: boolean;
	onSend?: (body: string, attachment: File | undefined) => Promise<void>;
	onLoadOlder?: () => void | Promise<void>;
	attachmentPreviewURLs?: Record<string, string>;
	ownSide?: Message['senderType'];
	readerSenderType?: Message['senderType'];
	readerSupportPersonId?: string;
	earlierLabel?: string;
	replyLabel?: string;
	cannotSendReason?: string;
	sentConfirmation?: string;
	emptyMessage?: string;
	composeRequest?: number;
	isDocked?: boolean;
	landsOnNewest?: boolean;
	showsFaces?: boolean;
	aboveReply?: Snippet;
}

async function setup({
	messages: messagesOption = messages,
	error = '',
	hasMore = false,
	isLoadingOlder = false,
	onSend = vi.fn().mockResolvedValue(undefined),
	onLoadOlder = vi.fn(),
	attachmentPreviewURLs = {},
	ownSide = 'staff',
	readerSenderType,
	earlierLabel,
	replyLabel,
	cannotSendReason,
	sentConfirmation,
	emptyMessage,
	composeRequest,
	isDocked,
	landsOnNewest,
	showsFaces,
	aboveReply,
	readerSupportPersonId
}: SetupOptions = {}) {
	const onDownloadAttachment = vi.fn();
	const { container, rerender } = await render(MessageThread, {
		timeZone: 'America/New_York',
		messages: messagesOption,
		error,
		hasMore,
		isLoadingOlder,
		onLoadOlder,
		onSend,
		onDownloadAttachment,
		attachmentPreviewURLs,
		ownSide,
		readerSenderType,
		readerSupportPersonId,
		earlierLabel,
		replyLabel,
		cannotSendReason,
		sentConfirmation,
		emptyMessage,
		composeRequest,
		isDocked,
		landsOnNewest,
		showsFaces,
		aboveReply
	});
	return { container, rerender, onLoadOlder, onSend, onDownloadAttachment };
}

function recordScrolls(): Element[] {
	const scrolled: Element[] = [];
	vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
		scrolled.push(this);
	});
	return scrolled;
}

describe('MessageThread.svelte above the reply row (#3933)', () => {
	const aboveReply = createRawSnippet(() => ({ render: () => '<p>Call us</p>' }));

	it('draws what it is given after the newest Message and before the reply field, and lands on it', async () => {
		const scrolled = recordScrolls();
		await setup({ aboveReply });

		const words = page.getByText('Call us').element();
		const following = Node.DOCUMENT_POSITION_FOLLOWING;
		expect(page.getByText('A photo for you').element().compareDocumentPosition(words) & following).toBeTruthy();
		expect(words.compareDocumentPosition(page.getByRole('textbox').element()) & following).toBeTruthy();
		await vi.waitFor(() => expect(scrolled.at(-1)?.contains(words)).toBe(true));
	});
});

describe('MessageThread.svelte thread', () => {
	it('says the empty words the caller gives it, with the reply row under them', async () => {
		await setup({ messages: [], emptyMessage: 'No Messages yet.' });

		await expect.element(page.getByText('No Messages yet.')).toBeVisible();
		await expect.element(page.getByRole('textbox')).toBeVisible();
	});

	it('draws just the reply row when the empty words are empty', async () => {
		await setup({ messages: [], emptyMessage: '' });

		await expect.element(page.getByRole('textbox')).toBeVisible();
		expect(page.getByText('No messages yet.').elements()).toHaveLength(0);
	});

	it('draws no day separator and no rule above the reply row on an empty thread', async () => {
		const { container } = await setup({ messages: [], emptyMessage: 'No Messages yet.' });

		expect(container.querySelectorAll('li.day')).toHaveLength(0);
		expect(container.querySelector('form.reply')!.classList.contains('is-empty')).toBe(true);
	});

	it('renders each message with its sender, time and body, in a list', async () => {
		await setup();

		expect(page.getByRole('listitem').elements().length).toBeGreaterThanOrEqual(2);
		await expect.element(page.getByText('Hello there')).toBeVisible();
		await expect.element(page.getByText('Ada Lovelace, 7:00am', { exact: true }).last()).toBeVisible();
		await expect.element(page.getByText('A photo for you')).toBeVisible();
		await expect.element(page.getByText('Grace Hopper, 7:00am', { exact: true }).last()).toBeVisible();
	});

	it('reads each time alone in a time element, and each day as a centered separator, in the Practice zone', async () => {
		const { container } = await setup();

		await expect.element(page.getByText(/^Thu, Jan 1(, 2026)?$/)).toBeVisible();
		await expect.element(page.getByText(/^Fri, Jan 2(, 2026)?$/)).toBeVisible();
		const times = [...container.querySelectorAll('time')];
		expect(times.map((time) => time.textContent)).toEqual(['7:00am', '7:00am']);
		expect(times[0]).toHaveAttribute('datetime', '2026-01-01T12:00:00Z');
	});

	// A run is one sender's Messages in a row on one day: who and when are
	// said once under its last bubble, as a range where it spans minutes.
	// Every bubble still names its sender to a screen reader. svelte-tests.md
	// case 1: the visible line and the hidden one carry the same words.
	it('says who and when once under a run, and still gives every Message its sender to a screen reader', async () => {
		const { container } = await setup({ messages: run });

		const under = [...container.querySelectorAll(':scope li.run-meta')];
		expect(under.map((line) => line.textContent.trim())).toEqual([
			'Ada Lovelace, 7:00 to 7:05am',
			'Katherine Johnson, 7:06am',
			'Katherine Johnson, 7:00am'
		]);
		const named = [...container.querySelectorAll(':scope li.message > .visually-hidden')];
		expect(named.map((name) => name.textContent.replaceAll(/\s+/g, ' ').trim())).toEqual([
			'Ada Lovelace, 7:00am',
			'Ada Lovelace, 7:05am',
			'Katherine Johnson, 7:06am',
			'Katherine Johnson, 7:00am'
		]);
	});

	// #2023: a message is labeled by who sent it, never by a role in
	// brackets, and the reader's own messages read "You".
	it('names each sender with no role, and the reader as "You"', async () => {
		const { container } = await setup({ readerSenderType: 'client', ownSide: 'client' });

		await expect.element(page.getByText('Ada Lovelace, 7:00am', { exact: true }).last()).toBeVisible();
		await expect.element(page.getByText('You, 7:00am', { exact: true }).last()).toBeVisible();
		expect(page.getByText('Grace Hopper').elements()).toHaveLength(0);
		expect(container.textContent).not.toMatch(/\((client|staff)\)/);
	});

	it('draws a circle beside the other side\'s name when it shows faces, and none beside the reader\'s own', async () => {
		const { container } = await setup({ showsFaces: true, readerSenderType: 'client', ownSide: 'client' });

		const lines = [...container.querySelectorAll(':scope li.run-meta')];
		expect(lines.map((line) => line.querySelectorAll('.avatar').length)).toEqual([1, 0]);
	});

	it('draws no circle by default', async () => {
		const { container } = await setup();

		expect(container.querySelectorAll('.avatar')).toHaveLength(0);
	});

	it('omits the body paragraph for an attachment-only message with no body text', async () => {
		const { container } = await setup({
			messages: [{ ...messages[1]!, body: '' }]
		});

		expect(container.querySelector(':scope li.message p')).not.toBeInTheDocument();
	});

	it('renders the error as a Notice when set', async () => {
		await setup({ error: "We couldn't load the messages." });

		await expect.element(page.getByRole('alert')).toHaveTextContent("We couldn't load the messages.");
	});

	it('renders an attachment download button and calls onDownloadAttachment with the messageId and filename', async () => {
		const { onDownloadAttachment } = await setup();

		await page.getByRole('button', { name: 'photo.png' }).click();

		expect(onDownloadAttachment).toHaveBeenCalledWith('m2', 'photo.png');
	});

	it('renders an inline preview image when attachmentPreviewURLs has an entry for the message', async () => {
		const { container } = await setup({ attachmentPreviewURLs: { m2: 'blob:preview-url' } });

		const image = container.querySelector('img.attachment-preview');
		expect(image).toHaveAttribute('src', 'blob:preview-url');
		expect(image).toHaveAttribute('alt', 'photo.png');
	});

	it('renders no preview image when attachmentPreviewURLs has no entry for the message', async () => {
		const { container } = await setup();

		expect(container.querySelector('img.attachment-preview')).not.toBeInTheDocument();
	});

	it('holds the preview’s box for an image still loading, and none for a PDF', async () => {
		const { container } = await setup({
			messages: [messages[1]!, { ...messages[1]!, messageId: 'm3', attachmentFilename: 'plan.pdf', attachmentContentType: 'application/pdf' }]
		});

		expect(container.querySelectorAll('div.attachment-preview')).toHaveLength(1);
	});

	it('lets the box go for an image that did not load, and keeps its name and download', async () => {
		const { container } = await setup({ attachmentPreviewURLs: { m2: '' } });

		expect(container.querySelectorAll('.attachment-preview')).toHaveLength(0);
		await expect.element(page.getByRole('button', { name: 'Download photo.png' })).toBeVisible();
	});

	it('scrolls the newest Message into view when the thread opens with its Messages', async () => {
		const scrolled = recordScrolls();
		await setup({ messages });

		await expect.poll(() => scrolled.map((element) => element.textContent)).toEqual(['Grace Hopper, 7:00am']);
		vi.restoreAllMocks();
	});

	it('scrolls to the newest once, when the Messages land after the thread opened', async () => {
		const scrolled = recordScrolls();
		const { rerender } = await setup({ messages: [] });

		await rerender({ messages });
		await expect.poll(() => scrolled.map((element) => element.textContent)).toEqual(['Grace Hopper, 7:00am']);
		await rerender({ messages: [...messages] });
		await new Promise((resolve) => { setTimeout(resolve, 50); });

		expect(scrolled).toHaveLength(1);
		vi.restoreAllMocks();
	});

	it('never scrolls a page that holds more than the thread when its Messages land', async () => {
		const scrolled = recordScrolls();
		const { rerender } = await setup({ messages: [], landsOnNewest: false });

		await rerender({ messages });
		await new Promise((resolve) => { setTimeout(resolve, 50); });

		expect(scrolled).toHaveLength(0);
		vi.restoreAllMocks();
	});
});

describe('MessageThread.svelte earlier Messages', () => {
	it('renders no earlier control when hasMore is false', async () => {
		await setup();

		await expect.element(page.getByRole('button', { name: 'Load older messages' })).not.toBeInTheDocument();
	});

	it('renders a control with the caller’s words and calls onLoadOlder when clicked', async () => {
		const { onLoadOlder } = await setup({ hasMore: true, earlierLabel: 'Show earlier Messages' });

		await page.getByRole('button', { name: 'Show earlier Messages' }).click();

		expect(onLoadOlder).toHaveBeenCalledOnce();
	});

	it('moves focus to the first Message that appeared above', async () => {
		const older: Message = { ...messages[0]!, messageId: 'm0', body: 'Earlier still', createdAt: '2025-12-31T12:00:00Z' };
		const { rerender } = await setup({
			hasMore: true,
			onLoadOlder: async () => {
				await rerender({ messages: [older, ...messages] });
			}
		});

		await page.getByRole('button', { name: 'Load older messages' }).click();

		await expect.poll(() => document.activeElement?.textContent).toContain('Earlier still');
	});

	it('leaves focus where it is when nothing new appeared', async () => {
		await setup({ hasMore: true });

		await page.getByRole('button', { name: 'Load older messages' }).click();

		expect(document.activeElement?.tagName).not.toBe('LI');
	});
});

const messageField = () => page.getByRole('textbox');
const attachmentField = () => page.getByLabelText('Attach a file');
const send = () => page.getByRole('button', { name: 'Send' }).click();
const summary = () => page.getByRole('alert').filter({ hasText: 'There is a problem' });

function fileOf(size: number, name: string, type: string): File {
	return new File([new Uint8Array(size)], name, { type });
}

function fileReporting(size: number, name: string, type: string): File {
	return Object.defineProperty(new File([], name, { type }), 'size', { value: size });
}

// A locator's upload() sends the file's bytes to the browser, which is the cost this avoids: the component reads only file.size.
function choose(file: File) {
	const input = document.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw new Error('no file input');
	const transfer = new DataTransfer();
	transfer.items.add(file);
	input.files = transfer.files;
	input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('MessageThread.svelte reply row', () => {
	it('names the field by the caller’s words, as its accessible name and placeholder', async () => {
		await setup({ replyLabel: 'Message Camille' });

		await expect.element(page.getByRole('textbox', { name: 'Message Camille' })).toHaveAttribute('placeholder', 'Message Camille');
	});

	it('offers a real file control named "Attach a file", that takes the types the hint names', async () => {
		await setup();

		await expect.element(attachmentField()).toHaveAttribute('type', 'file');
		await expect.element(attachmentField()).toHaveAttribute('accept', ATTACHMENT_ACCEPT);
		await expect.element(attachmentField()).toHaveAccessibleDescription(ATTACHMENT_HINT);
		await expect.element(attachmentField()).not.toHaveAttribute('aria-invalid');
	});

	it('calls onSend with the typed body and selected attachment on submit', async () => {
		const { onSend } = await setup();

		await messageField().fill('New message');
		const file = fileOf(4, 'notes.pdf', 'application/pdf');
		await attachmentField().upload(file);
		await send();

		expect(onSend).toHaveBeenCalledWith('New message', file);
	});

	it('shows the chosen file’s name with its limits, and takes it away on Remove', async () => {
		const { onSend } = await setup();

		await attachmentField().upload(fileOf(4, 'notes.pdf', 'application/pdf'));
		await expect.element(page.getByText('notes.pdf', { exact: true })).toBeVisible();
		await expect.element(page.getByText(ATTACHMENT_HINT, { exact: true }).last()).toBeVisible();
		await page.getByRole('button', { name: 'Remove notes.pdf' }).click();

		expect(page.getByText('notes.pdf', { exact: true }).elements()).toHaveLength(0);
		await expect.element(messageField()).toHaveFocus();
		await messageField().fill('Words only');
		await send();
		expect(onSend).toHaveBeenCalledWith('Words only', undefined);
	});

	it('clears the message and the file after a successful send, and keeps focus in the field', async () => {
		const { onSend } = await setup();

		await messageField().fill('New message');
		await attachmentField().upload(fileOf(4, 'photo.png', 'image/png'));
		await send();
		await expect.element(messageField()).toHaveValue('');
		await expect.element(attachmentField()).toHaveValue('');
		await expect.element(messageField()).toHaveFocus();

		// The cleared file is not sent again with the next message.
		await messageField().fill('Second message');
		await send();
		expect(onSend).toHaveBeenLastCalledWith('Second message', undefined);
	});

	it('brings the sent Message into view above the docked row', async () => {
		const scrolled = recordScrolls();
		await setup();
		scrolled.length = 0;

		await messageField().fill('New message');
		await send();

		await expect.poll(() => scrolled.length).toBeGreaterThan(0);
		vi.restoreAllMocks();
	});

	it('marks the send button busy while a send is in flight', async () => {
		await setup({ onSend: () => new Promise<void>(() => {}) });

		await messageField().fill('New message');
		await send();

		await expect.element(page.getByRole('button', { name: 'Send' })).toHaveAttribute('aria-busy', 'true');
	});

	it.each([
		['a file over 10MB', fileReporting(MAX_ATTACHMENT_BYTES + 1, 'scan.jpg', 'image/jpeg'), ATTACHMENT_TOO_LARGE, true],
		['an empty file', fileOf(0, 'photo.png', 'image/png'), ATTACHMENT_EMPTY, false],
		['a file that is neither an image nor a PDF', fileOf(4, 'notes.txt', 'text/plain'), ATTACHMENT_WRONG_TYPE, false],
		['an iPhone HEIC photo', fileOf(4, 'IMG_0001.HEIC', 'image/heic'), ATTACHMENT_WRONG_TYPE, false]
	])('refuses %s against the attachment before sending', async (_name, file, words, withoutBytes) => {
		const { onSend } = await setup();

		if (withoutBytes) choose(file);
		else await attachmentField().upload(file);
		await send();

		expect(onSend).not.toHaveBeenCalled();
		await expect.element(summary().getByRole('link', { name: words })).toBeVisible();
		await expect.element(attachmentField()).toHaveAttribute('aria-invalid', 'true');
		await expect.element(attachmentField()).toHaveAccessibleDescription(`${ATTACHMENT_HINT} ${words}`);
	});

	it('refuses an empty reply against the message before sending', async () => {
		const { onSend } = await setup();

		await send();

		expect(onSend).not.toHaveBeenCalled();
		await expect.element(summary().getByRole('link', { name: MESSAGE_OR_FILE })).toBeVisible();
		await expect.element(messageField()).toHaveAccessibleDescription(MESSAGE_OR_FILE);
		await expect.element(messageField()).toHaveAttribute('aria-invalid', 'true');
	});

	it('shows a refusal the server keys to the attachment against the attachment, and keeps the draft', async () => {
		const onSend = vi.fn().mockRejectedValue(
			new RefusalError(ATTACHMENT_WRONG_TYPE, { attachment: ATTACHMENT_WRONG_TYPE })
		);
		await setup({ onSend });

		await messageField().fill('New message');
		await attachmentField().upload(fileOf(4, 'photo.png', 'image/png'));
		await send();

		await expect.element(summary().getByRole('link', { name: ATTACHMENT_WRONG_TYPE })).toBeVisible();
		await expect
			.element(attachmentField())
			.toHaveAccessibleDescription(`${ATTACHMENT_HINT} ${ATTACHMENT_WRONG_TYPE}`);
		await expect.element(messageField()).toHaveValue('New message');
	});

	it('shows a refusal the server keys to the message against the message', async () => {
		const onSend = vi.fn().mockRejectedValue(new RefusalError(MESSAGE_OR_FILE, { body: MESSAGE_OR_FILE }));
		await setup({ onSend });

		await messageField().fill('Hello');
		await send();

		expect(onSend).toHaveBeenCalledOnce();
		await expect.element(messageField()).toHaveAccessibleDescription(MESSAGE_OR_FILE);
	});

	it('shows a refusal that names no field in the summary, with no link', async () => {
		const onSend = vi.fn().mockRejectedValue(new Error(SERVICE_PROBLEM));
		await setup({ onSend });

		await messageField().fill('New message');
		await send();

		await expect.element(summary().getByText(SERVICE_PROBLEM)).toBeVisible();
		await expect.element(summary().getByRole('link')).not.toBeInTheDocument();
		await expect.element(messageField()).toHaveValue('New message');
	});

	it('says the connection’s words when the request never arrived, keeping the draft and focus in the field', async () => {
		const onSend = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
		await setup({ onSend });

		await messageField().fill('New message');
		await send();

		await expect.element(page.getByRole('alert')).toHaveTextContent(CONNECTION_PROBLEM);
		await expect.element(page.getByText('Failed to fetch')).not.toBeInTheDocument();
		await expect.element(messageField()).toHaveValue('New message');
		await expect.element(messageField()).toHaveFocus();
	});

	it('takes the connection’s words away when the next send goes through', async () => {
		const onSend = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(undefined);
		await setup({ onSend });

		await messageField().fill('New message');
		await send();
		await expect.element(page.getByText(CONNECTION_PROBLEM)).toBeVisible();
		await send();

		await expect.element(page.getByText(CONNECTION_PROBLEM)).not.toBeInTheDocument();
	});

	it('focuses the field when the caller asks, and not for a request raised before it mounted (#2755)', async () => {
		const { rerender } = await setup({ composeRequest: 3 });
		await expect.element(messageField()).not.toHaveFocus();

		await rerender({ composeRequest: 4 });

		await expect.element(messageField()).toHaveFocus();
	});

	it('brings the newest Message into view before it focuses the field, and keeps the row’s height for it to clear', async () => {
		const scrolled = recordScrolls();
		const { rerender, container } = await setup({ composeRequest: 0 });
		scrolled.length = 0;

		await rerender({ composeRequest: 1 });

		await expect.element(messageField()).toHaveFocus();
		expect(scrolled.map((element) => element.textContent)).toEqual(['Grace Hopper, 7:00am']);
		const rowHeight = Math.ceil(container.querySelector('form')!.getBoundingClientRect().height);
		await expect
			.poll(() => (container.querySelector('.thread') as HTMLElement).style.getPropertyValue('--reply-row-block-size'))
			.toBe(`${rowHeight}px`);
		vi.restoreAllMocks();
	});

	it('lands with the reply row on the screen under the newest Message (#3298)', async () => {
		await page.viewport(375, 740);
		const { rerender, container } = await setup({ composeRequest: 0, isDocked: false, landsOnNewest: false });
		const thread = container.querySelector<HTMLElement>('.thread')!;
		thread.style.marginBlock = '1000px';

		await rerender({ composeRequest: 1 });

		await expect.element(messageField()).toHaveFocus();
		await expect.poll(() => container.querySelector('form')!.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight + 1);
		expect(container.querySelector('li.run-meta:last-child')!.getBoundingClientRect().top).toBeGreaterThan(0);
	});

	it('focuses the field with nothing to scroll to on an empty thread', async () => {
		const { rerender } = await setup({ messages: [], composeRequest: 0 });

		await rerender({ composeRequest: 1 });

		await expect.element(messageField()).toHaveFocus();
	});
});

// #2210: the status is announced and Send keeps the field's focus: the next
// Message is one tap away.
describe('MessageThread.svelte confirmation (#2210)', () => {
	const words = 'Message sent. Riverside Doulas will see it and reply here.';

	it('says the message was sent, in the words given', async () => {
		await setup({ sentConfirmation: words });

		await messageField().fill('Did that go through?');
		await send();

		await expect.element(page.getByRole('status').filter({ hasText: words })).toBeVisible();
	});

	it('says "Message sent." when no words are given, and lets it go when the next one is typed', async () => {
		await setup();

		await messageField().fill('Did that go through?');
		await send();
		await expect.element(page.getByRole('status').filter({ hasText: 'Message sent.' })).toBeVisible();
		await messageField().fill('And another');

		expect(page.getByRole('status').elements()).toHaveLength(0);
	});

	it('takes back an earlier "sent" when the next send fails', async () => {
		const onSend = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error(SERVICE_PROBLEM));
		await setup({ onSend, sentConfirmation: words });

		await messageField().fill('First');
		await send();
		await expect.element(page.getByRole('status').filter({ hasText: words })).toBeVisible();
		await messageField().fill('Second');
		await send();

		await expect.element(summary().getByText(SERVICE_PROBLEM)).toBeVisible();
		expect(page.getByRole('status').filter({ hasText: words }).elements()).toHaveLength(0);
		await expect.element(messageField()).toHaveValue('Second');
	});
});

describe('MessageThread.svelte where no message can be sent (#2004)', () => {
	it('offers no reply row at all, and says why', async () => {
		const { rerender } = await setup({ cannotSendReason: 'The thread opens once Grace has accepted.', composeRequest: 0 });
		await rerender({ composeRequest: 1 });

		await expect.element(page.getByText('The thread opens once Grace has accepted.')).toBeVisible();
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
		expect(page.getByRole('button', { name: 'Send' }).elements()).toHaveLength(0);
	});
});

const isOwn = (body: string) => page.getByText(body, { exact: true }).element().closest('li')?.classList.contains('own');

describe('a thread two people write on the Client\'s side (ADR-0083)', () => {
	const both: Message[] = [
		{ ...messages[1]!, messageId: 'b1', body: 'From Grace', attachmentFilename: undefined, attachmentContentType: undefined, createdAt: '2026-01-02T12:00:00Z' },
		{ ...messages[1]!, messageId: 'b2', body: 'From Alex', senderName: 'Alex Rivera', supportPersonId: 'support-1', attachmentFilename: undefined, attachmentContentType: undefined, createdAt: '2026-01-02T12:01:00Z' }
	];
	it('names each to Staff, and does not run the two together', async () => {
		await setup({ messages: both });

		await expect.element(page.getByText('Grace Hopper, 7:00am', { exact: true }).last()).toBeVisible();
		await expect.element(page.getByText('Alex Rivera, 7:01am', { exact: true }).last()).toBeVisible();
	});

	it('is You to the Client for their own message only', async () => {
		await setup({ messages: both, ownSide: 'client', readerSenderType: 'client' });

		await expect.element(page.getByText('You, 7:00am', { exact: true }).last()).toBeVisible();
		await expect.element(page.getByText('Alex Rivera, 7:01am', { exact: true }).last()).toBeVisible();
		expect([isOwn('From Grace'), isOwn('From Alex')]).toEqual([true, false]);
	});

	it('is You to the other person for theirs only', async () => {
		await setup({ messages: both, ownSide: 'client', readerSenderType: 'client', readerSupportPersonId: 'support-1' });

		await expect.element(page.getByText('Grace Hopper, 7:00am', { exact: true }).last()).toBeVisible();
		await expect.element(page.getByText('You, 7:01am', { exact: true }).last()).toBeVisible();
		expect([isOwn('From Grace'), isOwn('From Alex')]).toEqual([false, true]);
	});
});

describe('a Message written with no signal (#1933)', () => {
	it('stands as not sent yet, and the form says it is on this device', async () => {
		await setup({
			messages: [...messages, { ...messages[0]!, messageId: 'unsent-1', body: 'On my way' }],
			sentConfirmation: 'Message sent',
			onSend: async () => {
				unsentState.kept += 1;
			}
		});
		await expect.element(page.getByText('Not sent yet')).toBeVisible();

		await page.getByRole('textbox').fill('Two minutes');
		await page.getByRole('button', { name: 'Send', exact: true }).click();

		await expect.element(page.getByText('Kept on this device, not sent yet')).toBeVisible();
		await expect.element(page.getByText('Message sent')).not.toBeInTheDocument();
	});

	it('says when it was written, once it is sent', async () => {
		await setup({ messages: [{ ...messages[0]!, writtenAt: '2026-01-01T10:14:00Z' }] });
		await expect.element(page.getByText(/^Written .*5:14am$/)).toBeVisible();
		await expect.element(page.getByText('Not sent yet')).not.toBeInTheDocument();
	});
});
