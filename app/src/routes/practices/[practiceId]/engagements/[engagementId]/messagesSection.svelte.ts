import { apiFetchWithSession } from '#lib/api.js';
import { triggerBlobDownload } from '#lib/blobDownload.js';
import type { Message } from '#lib/components/organisms/MessageThread.types.js';
import { formatActivityDay } from '#lib/dates.js';
import { downloadAttachment, loadAttachmentPreviews, loadMessagesPage, sendMessage, type MessagesPage } from '#lib/engagementDetail.js';
import type { CursorPage } from '#lib/paginatedList.svelte.js';
import { subscribeToThreadPushMessages } from '#lib/pushRefresh.js';
import { SectionState } from '#lib/sectionState.svelte.js';
import { messagesWithUnsent } from '#lib/unsentOverlay.js';
import { isUnsentId } from '#lib/unsentWrites.svelte.js';
import { ThreadPages } from '#lib/threadPages.svelte.js';
import { firstShownMessage, unansweredSince } from '#lib/threadSummary.js';
import type { PageData } from './$types';
import type { EngagementFacts } from './engagementFacts.svelte.js';
import { messagesLine, type LineState, type ReadStatus } from './sectionLines.js';

export interface MessagesScreen {
	facts: Pick<EngagementFacts, 'current' | 'changed' | 'reads'>;
	session: () => PageData['session'];
	reference: () => { practiceId: string; engagementId: string };
}

const OLDER_FAILURE = "We couldn't load the earlier Messages.";

// From the last Message a Staff member sent, so the Client's are read with what they answer; the rest in place on request.
const SHOWN_MESSAGES = 1;

export class MessagesSection {
	readonly #screen: MessagesScreen;
	readonly #read = new SectionState<(CursorPage<Message> & Pick<MessagesPage, 'isFromDevice'>) | undefined>(undefined);
	readonly #download = new SectionState<void>(undefined);
	readonly #olderPreviews = new SectionState<void>(undefined);
	#page = $state.raw<CursorPage<Message>>();
	readonly #pages = new ThreadPages<Message>({
		read: () => this.#page,
		write: (page) => {
			this.#page = page;
		},
		loadPage: (cursor) => loadMessagesPage(apiFetchWithSession, this.#screen.reference(), cursor),
		failureMessage: OLDER_FAILURE
	});
	#isEarlierShown = $state(false);
	#isFromDevice = false;
	// Read when the thread loads, so a send adds to the bottom and takes nothing from the top.
	#firstShownId = $state<string>();
	#composeRequest = $state(0);
	readonly #previewURLs = $state<Record<string, string>>({});
	#unsubscribe: () => void = () => {};

	readonly #items = $derived.by(() => messagesWithUnsent(this.#screen.reference().engagementId, this.#pages.items));

	readonly #shown = $derived.by(() => {
		const items = this.#items;
		const start = this.#isEarlierShown ? 0 : items.findIndex((message) => message.messageId === this.#firstShownId);
		return items.slice(Math.max(0, start));
	});

	readonly #line = $derived.by((): LineState => {
		let read: ReadStatus = 'loading';
		if (this.#read.error) read = 'failed';
		else if (this.#read.hasSettled) read = 'ready';
		const items = this.#items;
		const unansweredAt = unansweredSince(items);
		return messagesLine({
			read,
			hasMessages: this.#screen.facts.current.hasMessages,
			count: items.length,
			unansweredSince: unansweredAt ? formatActivityDay(unansweredAt, this.#screen.session().timezone) : undefined
		});
	});

	// The Messages already read come first, then the BFF's older pages.
	showEarlier = async (): Promise<void> => {
		const hasHidden = this.#shown.length < this.#items.length;
		this.#isEarlierShown = true;
		if (hasHidden) return;
		await this.#pages.loadOlder();
		await this.#olderPreviews.mutate(() => this.#loadPreviews(), OLDER_FAILURE);
	};

	// Throws on a refusal; MessageThread shows it against its field.
	send = async (body: string, attachment: File | undefined): Promise<void> => {
		const created = await sendMessage(apiFetchWithSession, this.#screen.reference(), body, attachment);
		// One the device kept is laid over the thread until it is sent.
		if (isUnsentId(created.messageId)) return;
		this.#pages.add(created);
		await this.#screen.facts.changed('messageSent');
	};

	download = async (messageId: string, filename: string): Promise<void> => {
		await this.#download.mutate(async () => {
			const blob = await downloadAttachment(apiFetchWithSession, this.#screen.reference(), messageId);
			triggerBlobDownload(blob, filename);
		}, "We couldn't download the attachment. Try again.");
	};

	constructor(screen: MessagesScreen) {
		this.#screen = screen;
		screen.facts.reads({
			messages: () => this.load(),
			attachmentPreviews: () => this.#loadPreviews()
		});
	}

	// Object URLs, because the attachment endpoint needs the session cookie, which a plain <img src> cannot send.
	async #loadPreviews(): Promise<void> {
		try {
			const loaded = await loadAttachmentPreviews(
				apiFetchWithSession,
				this.#screen.reference(),
				this.#pages.items,
				this.#previewURLs
			);
			Object.assign(this.#previewURLs, loaded);
		} catch (error) {
			// A thread from the device has no pictures (#1931), and "No signal" says why.
			if (!this.#isFromDevice) throw error;
		}
	}

	load(): Promise<void> {
		return this.#pages.refresh(() =>
			this.#read.load(
				() => loadMessagesPage(apiFetchWithSession, this.#screen.reference(), ''),
				"We couldn't load the Messages.",
				{
					hold: 'messages',
					apply: async (page) => {
						this.#page = page;
						this.#isFromDevice = page.isFromDevice ?? false;
						this.#firstShownId = firstShownMessage(page.items, SHOWN_MESSAGES)?.messageId;
						await this.#loadPreviews();
					},
					canRedraw: () => !this.#isEarlierShown && !this.#pages.isLoadingOlder
				}
			)
		);
	}

	listen(): void {
		this.#unsubscribe = subscribeToThreadPushMessages(this.#screen.reference().engagementId, () => {
			void this.load();
		});
	}

	release(): void {
		for (const url of Object.values(this.#previewURLs)) URL.revokeObjectURL(url);
		this.#unsubscribe();
	}

	compose(): void {
		this.#composeRequest += 1;
	}

	get composeRequest(): number {
		return this.#composeRequest;
	}

	get hasSettled(): boolean {
		return this.#read.hasSettled;
	}

	get isOutOfDate(): boolean {
		return this.#read.isOutOfDate;
	}

	get error(): string {
		return this.#read.errorInPlace;
	}

	get isShown(): boolean {
		return this.hasSettled && !this.error;
	}

	get isEmpty(): boolean {
		return this.#items.length === 0;
	}

	get messages(): Message[] {
		return this.#shown;
	}

	get hasEarlier(): boolean {
		return this.#shown.length < this.#items.length || this.#pages.hasMore;
	}

	get isLoadingOlder(): boolean {
		return this.#pages.isLoadingOlder || this.#olderPreviews.isBusy;
	}

	get threadError(): string {
		return this.#pages.error || this.#olderPreviews.error || this.#download.error;
	}

	get attachmentPreviewURLs(): Record<string, string> {
		return this.#previewURLs;
	}

	get line(): LineState {
		return this.#line;
	}
}
