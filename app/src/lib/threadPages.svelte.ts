/**
 * How a message thread pages: backwards, from the newest page, one older
 * page at a time, on a page of rows somebody else holds (#1123).
 *
 * A module beside `PaginatedList`, not a prepend mode on it. That class
 * owns its rows; a thread's are held by the screen (the portal holds them
 * between visits, ADR-0078), are read again on a push, and gain a row on a
 * send. A prepend mode would have to take all three in, and every list
 * would carry them.
 *
 * Nothing here counts generations. An older page belongs in front of the
 * rows only while they still begin where it was asked from, so one that
 * arrives after the cursor has moved is dropped, and so is its failure. It
 * waits for a first page still on its way before it is judged.
 */

import { CONNECTION_PROBLEM } from './formErrors.js';
import type { CursorPage } from './paginatedList.svelte.js';

export interface ThreadPagesOptions<Item> {
	read: () => CursorPage<Item> | undefined;
	write: (page: CursorPage<Item>) => void;
	loadPage: (cursor: string) => Promise<CursorPage<Item>>;
	failureMessage: string;
}

export class ThreadPages<Item extends { messageId: string }> {
	readonly #options: ThreadPagesOptions<Item>;
	#reread: (() => Promise<unknown>) | undefined;
	#refreshing: Promise<void> | undefined;

	isLoadingOlder = $state(false);
	error = $state('');

	constructor(options: ThreadPagesOptions<Item>) {
		this.#options = options;
	}

	async #run(reread: () => Promise<unknown>): Promise<void> {
		await reread();
	}

	async #refreshed(): Promise<void> {
		let waited: Promise<void> | undefined;
		while (this.#refreshing && this.#refreshing !== waited) {
			waited = this.#refreshing;
			await waited;
		}
	}

	get items(): Item[] {
		return this.#options.read()?.items ?? [];
	}

	get hasMore(): boolean {
		return this.#options.read()?.hasMore ?? false;
	}

	async refresh(reread: () => Promise<unknown>): Promise<void> {
		const running = this.#run(reread);
		this.#reread = reread;
		this.#refreshing = running;
		try {
			await running;
		} finally {
			if (this.#refreshing === running) this.#refreshing = undefined;
		}
	}

	async loadOlder(): Promise<void> {
		const held = this.#options.read();
		if (!held?.hasMore || !held.nextCursor || this.isLoadingOlder) return;
		const cursor = held.nextCursor;
		this.error = '';
		this.isLoadingOlder = true;
		try {
			const older = await this.#options.loadPage(cursor);
			await this.#refreshed();
			const current = this.#options.read();
			if (current?.nextCursor !== cursor) return;
			this.#options.write({ ...older, items: [...older.items, ...current.items] });
		} catch (error_) {
			await this.#refreshed();
			if (this.#options.read()?.nextCursor !== cursor) return;
			if (error_ instanceof TypeError) this.error = CONNECTION_PROBLEM;
			else this.error = error_ instanceof Error ? error_.message : this.#options.failureMessage;
		} finally {
			this.isLoadingOlder = false;
		}
	}

	add(item: Item): void {
		const held = this.#options.read() ?? { items: [], hasMore: false };
		const others = held.items.filter((each) => each.messageId !== item.messageId);
		this.#options.write({ ...held, items: [...others, item] });
		if (this.#refreshing && this.#reread) void this.refresh(this.#reread);
	}
}
