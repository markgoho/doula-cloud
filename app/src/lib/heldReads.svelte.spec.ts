import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';

const page = vi.hoisted(() => ({ url: undefined as URL | undefined }));
vi.mock('./appState.svelte.js', () => ({ page }));

const {
	HELD_READS_LIMIT,
	beginRefresh,
	dropHeld,
	forgetHeldReads,
	heldRead,
	heldReadState,
	hold,
	holdKey,
	holdScope,
	isPersonBusy,
	isRefusedRead,
	noteWrite,
	sharedRead,
	whenAtRest,
	writesSoFar
} = await import('./heldReads.svelte.js');

afterEach(() => {
	page.url = undefined;
	document.body.replaceChildren();
});

describe('holdKey', () => {
	it('is the name and the whole address the page is at', () => {
		page.url = new URL('http://localhost/practices/p-1/clients?care=all&doula=d-1');

		expect(holdKey('clients')).toBe('clients /practices/p-1/clients?care=all&doula=d-1');
	});

	// The row open beside a list is in the address, and the list's read does not depend on it.
	it('keeps only the parameters a read depends on, in one order', () => {
		page.url = new URL('http://localhost/practices/p-1/invoices?invoice=i-9&b=2&a=1');

		expect(holdKey('invoices', [])).toBe('invoices /practices/p-1/invoices?');
		expect(holdKey('invoices', ['b', 'a'])).toBe('invoices /practices/p-1/invoices?a=1&b=2');
	});

	it("reads the browser's own address where the page has none", () => {
		expect(holdKey('page')).toBe(`page ${location.pathname}${location.search}`);
	});
});

describe('hold and heldRead', () => {
	it('gives back what was held, an undefined value included, and nothing for another key', () => {
		hold('a', { n: 1 }, writesSoFar());
		hold('b', undefined, writesSoFar());

		expect(heldRead('a')).toEqual({ value: { n: 1 } });
		expect(heldRead('b')).toEqual({ value: undefined });
		expect(heldRead('c')).toBeUndefined();
	});

	it('holds no answer to a read that began before a write landed', () => {
		const writes = writesSoFar();
		noteWrite('/api/practices/p-1/clients');

		hold('a', 1, writes);

		expect(heldRead('a')).toBeUndefined();
	});

	it('drops the least recently drawn read past the limit', () => {
		for (let index = 0; index < HELD_READS_LIMIT; index += 1) hold(`read-${index}`, index, writesSoFar());
		expect(heldRead('read-0')).toEqual({ value: 0 });

		hold('one more', 'x', writesSoFar());

		expect(heldRead('read-0')).toEqual({ value: 0 });
		expect(heldRead('read-1')).toBeUndefined();
		expect(heldRead('one more')).toEqual({ value: 'x' });
	});

	it('drops one read the service refused', () => {
		hold('a', 1, writesSoFar());

		dropHeld('a');

		expect(heldRead('a')).toBeUndefined();
	});
});

describe('noteWrite', () => {
	it('drops everything held after a write, and counts it', () => {
		hold('a', 1, writesSoFar());
		const before = heldReadState.writes;

		noteWrite('/api/practices/p-1/clients/c-1?x=1');

		expect(heldRead('a')).toBeUndefined();
		expect(heldReadState.writes).toBe(before + 1);
	});

	it.each([
		'/api/practices/p-1/clients/list',
		'/api/practices/p-1/clients/search',
		'/api/staff/accept-invite/lookup',
		'/api/practices/p-1/push-subscriptions',
		'/api/practices/p-1/push-subscriptions/endpoint',
		'/api/practices/p-1/my-engagement-requests/seen',
		'/api/practices/p-1/clients/export?all=true',
		'/api/staff/feedback'
	])('keeps what is held after %s, which changes nothing a page draws', (path) => {
		hold('a', 1, writesSoFar());

		noteWrite(path);

		expect(heldRead('a')).toEqual({ value: 1 });
	});
});

describe('holdScope', () => {
	it('keeps what is held for the same person and Practice, and drops it for another', () => {
		holdScope('staff s-1 p-1');
		hold('a', 1, writesSoFar());

		holdScope('staff s-1 p-1');
		expect(heldRead('a')).toEqual({ value: 1 });

		holdScope('staff s-2 p-1');
		expect(heldRead('a')).toBeUndefined();
	});
});

describe('forgetHeldReads', () => {
	it('drops everything and clears the sign', () => {
		hold('a', 1, writesSoFar());
		beginRefresh()('failed');
		beginRefresh();

		forgetHeldReads();

		expect(heldRead('a')).toBeUndefined();
		expect(heldReadState.refreshing).toBe(0);
		expect(heldReadState.isOutOfDate).toBe(false);
	});
});

describe('forgetHeldReads, with a read still running', () => {
	it('holds nothing that read returns once it lands', async () => {
		const running = Promise.withResolvers<number>();
		const shared = sharedRead('a', () => running.promise);

		forgetHeldReads();
		running.resolve(1);
		await shared;

		expect(heldRead('a')).toBeUndefined();
	});
});

describe('sharedRead', () => {
	it('runs one read per key at a time, and holds its answer when it lands', async () => {
		const answer = Promise.withResolvers<number>();
		const read = vi.fn(() => answer.promise);

		const first = sharedRead('a', read);
		const second = sharedRead('a', read);
		answer.resolve(3);

		await expect(first).resolves.toBe(3);
		await expect(second).resolves.toBe(3);
		expect(read).toHaveBeenCalledOnce();
		expect(heldRead('a')).toEqual({ value: 3 });
	});

	it('starts a new read once the last one settled or a write landed', async () => {
		const read = vi.fn(async () => 1);
		await sharedRead('a', read);
		await sharedRead('a', read);
		expect(read).toHaveBeenCalledTimes(2);

		const running = Promise.withResolvers<number>();
		void sharedRead('b', () => running.promise);
		noteWrite('/api/practices/p-1/visits');
		const after = vi.fn(async () => 2);
		await sharedRead('b', after);

		expect(after).toHaveBeenCalledOnce();
		running.resolve(1);
	});

	it('holds nothing for a read that failed', async () => {
		const failing = sharedRead('a', async () => {
			throw new Error('down');
		});

		await expect(failing).rejects.toThrow('down');

		expect(heldRead('a')).toBeUndefined();
	});
});

describe('beginRefresh', () => {
	it('counts refreshes while they run, and says the page may be out of date after a failure until one lands', () => {
		const one = beginRefresh();
		const two = beginRefresh();
		expect(heldReadState.refreshing).toBe(2);

		one('failed');
		one('fresh');
		expect(heldReadState.refreshing).toBe(1);
		expect(heldReadState.isOutOfDate).toBe(true);

		two('fresh');
		expect(heldReadState.refreshing).toBe(0);
		expect(heldReadState.isOutOfDate).toBe(false);
	});

	it('leaves the out-of-date line as it is for a refresh that went nowhere', () => {
		beginRefresh()('failed');

		beginRefresh()('gone');

		expect(heldReadState.isOutOfDate).toBe(true);
	});

	it('can begin inside an effect without the effect reading its own count', () => {
		const stop = $effect.root(() => {
			$effect(() => {
				beginRefresh();
			});
		});
		flushSync();

		expect(heldReadState.refreshing).toBe(1);
		stop();
	});
});

describe('isRefusedRead', () => {
	it.each([
		[401, true],
		[403, true],
		[404, true],
		[500, false]
	])('reads a %i as refused: %s', (status, isRefused) => {
		const failure = Object.assign(new Error('no'), { status });

		expect(isRefusedRead(failure)).toBe(isRefused);
	});

	it('reads a failure with no status as not refused', () => {
		expect(isRefusedRead(new TypeError('offline'))).toBe(false);
		expect(isRefusedRead('offline')).toBe(false);
	});
});

function focusOn(element: HTMLElement): HTMLElement {
	document.body.append(element);
	element.focus();
	return element;
}

describe('isPersonBusy', () => {
	it('is idle with nothing focused and no dialog open', () => {
		expect(isPersonBusy()).toBe(false);
	});

	it('is busy while a dialog is open', () => {
		const dialog = document.createElement('dialog');
		document.body.append(dialog);
		dialog.show();

		expect(isPersonBusy()).toBe(true);
	});

	it.each([
		['a text field', () => Object.assign(document.createElement('input'), { type: 'text' })],
		['a box of text', () => document.createElement('textarea')],
		['a select', () => document.createElement('select')],
		[
			'an editable region',
			() => Object.assign(document.createElement('div'), { contentEditable: 'true', tabIndex: 0 })
		]
	])('is busy while %s has focus', (_name, make) => {
		focusOn(make());

		expect(isPersonBusy()).toBe(true);
	});

	it('is idle while a checkbox or a button has focus', () => {
		focusOn(Object.assign(document.createElement('input'), { type: 'checkbox' }));
		expect(isPersonBusy()).toBe(false);

		focusOn(document.createElement('button'));
		expect(isPersonBusy()).toBe(false);
	});
});

describe('whenAtRest', () => {
	it('draws at once when the person is at rest', () => {
		const apply = vi.fn();

		whenAtRest(apply);

		expect(apply).toHaveBeenCalledOnce();
	});

	it('waits for the person to leave the field they are typing in', async () => {
		const field = focusOn(document.createElement('textarea'));
		const apply = vi.fn();

		whenAtRest(apply);
		expect(apply).not.toHaveBeenCalled();

		field.blur();
		await vi.waitFor(() => expect(apply).toHaveBeenCalledOnce());
	});

	it('waits for an open dialog to close, and keeps waiting while another stays open', async () => {
		const first = document.createElement('dialog');
		const second = document.createElement('dialog');
		document.body.append(first, second);
		first.show();
		second.show();
		const apply = vi.fn();

		whenAtRest(apply);
		first.close();
		await new Promise((settled) => setTimeout(settled, 20));
		expect(apply).not.toHaveBeenCalled();

		second.close();
		await vi.waitFor(() => expect(apply).toHaveBeenCalledOnce());
	});
});
