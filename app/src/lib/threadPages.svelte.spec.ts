import { describe, expect, it, vi } from 'vitest';
import { CONNECTION_PROBLEM } from './formErrors.js';
import type { CursorPage } from './paginatedList.svelte.js';
import { ThreadPages } from './threadPages.svelte.js';

interface Row {
	messageId: string;
}

const rows = (...ids: number[]): Row[] => ids.map((id) => ({ messageId: `m${id}` }));
const pageOf = (ids: number[], nextCursor?: string): CursorPage<Row> => ({
	items: rows(...ids),
	nextCursor,
	hasMore: nextCursor !== undefined
});

const deferred = <Value,>() => Promise.withResolvers<Value>();

function setup(first: CursorPage<Row> | undefined = pageOf([5, 6], 'before-5')) {
	let held = first;
	const older = deferred<CursorPage<Row>>();
	const loadPage = vi.fn(() => older.promise);
	const thread = new ThreadPages<Row>({
		read: () => held,
		write: (page) => {
			held = page;
		},
		loadPage,
		failureMessage: 'We could not load the earlier Messages.'
	});
	const refresh = () => {
		const answer = deferred<CursorPage<Row>>();
		const reread = vi.fn(async () => {
			held = await answer.promise;
		});
		return { ...answer, reread, done: thread.refresh(reread) };
	};
	const ids = () => thread.items.map((row) => row.messageId);
	const hold = (page: CursorPage<Row>) => {
		held = page;
	};
	return { thread, older, loadPage, refresh, ids, hold };
}

describe('ThreadPages reads older pages', () => {
	it('has nothing, and asks for nothing, before a page is held', async () => {
		const { thread, loadPage, hold } = setup();
		hold(undefined as never);

		expect(thread.items).toEqual([]);
		expect(thread.hasMore).toBe(false);
		await thread.loadOlder();
		expect(loadPage).not.toHaveBeenCalled();
	});

	it('puts the older page ahead of the rows, from the cursor, and moves the cursor', async () => {
		const { thread, older, loadPage, ids } = setup();

		const run = thread.loadOlder();
		expect(thread.isLoadingOlder).toBe(true);
		older.resolve(pageOf([3, 4]));
		await run;

		expect(loadPage).toHaveBeenCalledWith('before-5');
		expect(ids()).toEqual(['m3', 'm4', 'm5', 'm6']);
		expect(thread.hasMore).toBe(false);
		expect(thread.isLoadingOlder).toBe(false);
	});

	it('asks once when pressed twice', async () => {
		const { thread, older, loadPage } = setup();

		const first = thread.loadOlder();
		const second = thread.loadOlder();
		older.resolve(pageOf([4], 'before-4'));
		await Promise.all([first, second]);

		expect(loadPage).toHaveBeenCalledOnce();
	});

	it.each([
		[new Error('The Messages are gone.'), 'The Messages are gone.'],
		[new TypeError('Failed to fetch'), CONNECTION_PROBLEM],
		['nothing to say', 'We could not load the earlier Messages.']
	])('keeps the rows and says why after %s', async (thrown, said) => {
		const { thread, older, ids } = setup();

		const run = thread.loadOlder();
		older.reject(thrown);
		await run;

		expect(thread.error).toBe(said);
		expect(ids()).toEqual(['m5', 'm6']);
	});
});

describe('ThreadPages with a read of the first page', () => {
	it('drops an older page asked from where the rows no longer begin', async () => {
		const { thread, older, ids, hold } = setup();

		const run = thread.loadOlder();
		hold(pageOf([7, 8], 'before-7'));
		older.resolve(pageOf([3, 4], 'before-3'));
		await run;

		expect(ids()).toEqual(['m7', 'm8']);
		expect(thread.error).toBe('');
	});

	it('drops the failure of an older page nobody needs now', async () => {
		const { thread, older, hold } = setup();

		const run = thread.loadOlder();
		hold(pageOf([7, 8], 'before-7'));
		older.reject(new Error('gone'));
		await run;

		expect(thread.error).toBe('');
	});

	it('waits for a push still out, then drops the older page it made stale', async () => {
		const { thread, older, refresh, ids } = setup();

		const run = thread.loadOlder();
		const push = refresh();
		older.resolve(pageOf([3, 4], 'before-3'));
		push.resolve(pageOf([6, 7], 'before-6'));
		await Promise.all([run, push.done]);

		expect(ids()).toEqual(['m6', 'm7']);
	});

	it('waits for a push still out, then keeps the older page that still joins', async () => {
		const { thread, older, refresh, ids } = setup();

		const run = thread.loadOlder();
		const push = refresh();
		older.resolve(pageOf([3, 4], 'before-3'));
		push.resolve(pageOf([5, 6], 'before-5'));
		await Promise.all([run, push.done]);

		expect(ids()).toEqual(['m3', 'm4', 'm5', 'm6']);
	});

	it('waits for the last of two pushes', async () => {
		const { thread, older, refresh, ids } = setup();

		const run = thread.loadOlder();
		const first = refresh();
		older.resolve(pageOf([3, 4], 'before-3'));
		const second = refresh();
		first.resolve(pageOf([5, 6], 'before-5'));
		await first.done;
		second.resolve(pageOf([6, 7], 'before-6'));
		await Promise.all([run, second.done]);

		expect(ids()).toEqual(['m6', 'm7']);
	});

	it('shows an older page, then the push that lands after it, each Message once', async () => {
		const { thread, older, refresh, ids } = setup();

		const run = thread.loadOlder();
		older.resolve(pageOf([4], 'before-4'));
		await run;
		const push = refresh();
		push.resolve(pageOf([6, 7], 'before-6'));
		await push.done;

		expect(ids()).toEqual(['m6', 'm7']);
	});
});

describe('ThreadPages on a send', () => {
	it('adds the sent Message at the end', () => {
		const { thread, ids } = setup();

		thread.add({ messageId: 'm7' });

		expect(ids()).toEqual(['m5', 'm6', 'm7']);
		expect(thread.hasMore).toBe(true);
	});

	it('adds it to a thread not read', () => {
		const { thread, ids, hold } = setup();
		hold(undefined as never);

		thread.add({ messageId: 'm7' });

		expect(ids()).toEqual(['m7']);
	});

	it('does not show it twice when a read already brought it', () => {
		const { thread, ids } = setup();

		thread.add({ messageId: 'm6' });

		expect(ids()).toEqual(['m5', 'm6']);
	});

	it('reads again when a read was out, so the sent Message is not lost with it', async () => {
		const { thread, refresh, ids } = setup();
		const push = refresh();

		thread.add({ messageId: 'm7' });

		expect(push.reread).toHaveBeenCalledTimes(2);
		push.resolve(pageOf([6, 7], 'before-6'));
		await push.done;
		expect(ids()).toEqual(['m6', 'm7']);
	});
});
