import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceSecret, didKeepUnsent, forgetAtSignOut, forgetCopy, replaceCopy } from './deviceStore.js';
import {
	CLOSED_TAB_MS,
	forgetTyped,
	forgetTypedForms,
	keepTyped,
	openTypedForms,
	settleTypedForms,
	typed
} from './typedForms.js';
import {
	LATER_SECRET,
	PRACTICE,
	SECRET,
	allowed,
	emptyDevice,
	everythingOnDisk,
	giveSecret,
	rawRows,
	signedInWith
} from '#testing/deviceStore.js';

const TYPED = { givenName: 'Millie', phone: '585-555-0176' };
const hold = vi.fn(async () => {});

/**
What a page load does to this module: everything in memory goes, and the tab's own
name stays.
*/
async function reload(): Promise<void> {
	forgetTypedForms();
	await openTypedForms(hold);
}

function refuse(): never {
	throw new Error('refused');
}

const isOnDisk = () => expect.poll(() => rawRows('unsent')).toHaveLength(1);

beforeEach(async () => {
	await emptyDevice();
	sessionStorage.clear();
	hold.mockReset();
	hold.mockResolvedValue();
	forgetTypedForms();
});

afterEach(async () => {
	vi.restoreAllMocks();
	await emptyDevice();
});

describe('a form that is typed in and reloaded', () => {
	it('gives back what was typed in the same tab', async () => {
		await signedInWith(allowed('staff-1'));
		keepTyped('intake:p1', TYPED);
		await isOnDisk();

		await reload();

		expect(typed('intake:p1')).toEqual(TYPED);
		expect(typed('intake:p2')).toBeUndefined();
		expect(hold).not.toHaveBeenCalled();
	});

	it('keeps nothing readable without the key, on the device or in the tab', async () => {
		await signedInWith(allowed('staff-1'));
		keepTyped('intake:p1', TYPED);
		await isOnDisk();

		for (const kept of [await everythingOnDisk(), JSON.stringify({ ...sessionStorage })]) {
			expect(kept).not.toContain('Millie');
			expect(kept).not.toContain('585-555-0176');
		}
		expect(Object.keys(sessionStorage)).toEqual(['doulacloud-tab']);
	});

	it('keeps the last thing typed, however fast', async () => {
		await signedInWith(allowed('staff-1'));
		for (const givenName of ['M', 'Mi', 'Mil', 'Millie']) keepTyped('intake:p1', { givenName });
		keepTyped('intake:p1', { givenName: 'Millie' });
		await settleTypedForms();

		await reload();

		expect(typed('intake:p1')).toEqual({ givenName: 'Millie' });
	});

	it('drops one form that was sent, and the row with the last of them', async () => {
		await signedInWith(allowed('staff-1'));
		keepTyped('intake:p1', TYPED);
		keepTyped('note:e-1', 'Nine hours');
		await isOnDisk();

		forgetTyped('intake:p1');
		await settleTypedForms();
		await reload();
		expect(typed('intake:p1')).toBeUndefined();
		expect(typed('note:e-1')).toBe('Nine hours');

		forgetTyped('note:e-1');
		await expect.poll(() => rawRows('unsent')).toEqual([]);
	});

	it('does not undo what a page did before the copy was open', async () => {
		await signedInWith(allowed('staff-1'));
		keepTyped('intake:p1', TYPED);
		keepTyped('note:e-1', 'old');
		await isOnDisk();
		forgetTypedForms();

		forgetTyped('intake:p1');
		keepTyped('note:e-1', 'new');
		await openTypedForms(hold);

		expect(typed('intake:p1')).toBeUndefined();
		expect(typed('note:e-1')).toBe('new');
	});

	it('works in memory where the browser keeps nothing', async () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
		await signedInWith(allowed('staff-1'));

		await openTypedForms(hold);
		keepTyped('intake:p1', TYPED);
		await isOnDisk();

		expect(typed('intake:p1')).toEqual(TYPED);
	});

	it('leaves no name in the tab for a form that kept nothing', async () => {
		await signedInWith(allowed('staff-1'));

		forgetTyped('intake:p1');
		await settleTypedForms();

		expect(Object.keys(sessionStorage)).toEqual([]);
	});

	it('writes nothing for a form that was dropped before it was written', async () => {
		await signedInWith(allowed('staff-1'));

		keepTyped('intake:p1', TYPED);
		forgetTyped('intake:p1');
		await settleTypedForms();

		expect(await rawRows('unsent')).toEqual([]);
	});
});

describe('typing before the first sync', () => {
	it('is saved once the sync has made the session the holder', async () => {
		giveSecret(SECRET);
		keepTyped('intake:p1', TYPED);
		await settleTypedForms();
		expect(await rawRows('unsent')).toEqual([]);

		await replaceCopy(PRACTICE, deviceSecret()!, allowed('staff-1'));
		await settleTypedForms();
		await reload();

		expect(typed('intake:p1')).toEqual(TYPED);
	});
});

describe('the end of the session', () => {
	it('deletes it at sign-out, so signing in again in the tab finds nothing', async () => {
		await signedInWith(allowed('staff-1'));
		keepTyped('intake:p1', TYPED);
		await isOnDisk();

		forgetTypedForms();
		await forgetAtSignOut(SECRET);
		expect(await rawRows('unsent')).toEqual([]);

		await signedInWith(allowed('staff-1'), { secret: LATER_SECRET });
		await openTypedForms(hold);
		expect(typed('intake:p1')).toBeUndefined();
	});

	it('waits, on a page of no Practice, for one that can open it', async () => {
		await signedInWith(allowed('staff-1'));
		keepTyped('intake:p1', TYPED);
		await isOnDisk();
		giveSecret(LATER_SECRET);
		forgetTypedForms();

		await openTypedForms();
		expect(typed('intake:p1')).toBeUndefined();

		hold.mockImplementation(() => replaceCopy(PRACTICE, LATER_SECRET, allowed('staff-1')));
		await openTypedForms(hold);
		expect(typed('intake:p1')).toEqual(TYPED);
	});

	it('cannot be read after a session that timed out, until the same person signs in', async () => {
		await signedInWith(allowed('staff-1'));
		keepTyped('intake:p1', TYPED);
		await isOnDisk();
		await forgetCopy();

		await reload();
		expect(typed('intake:p1')).toBeUndefined();

		giveSecret(LATER_SECRET);
		hold.mockImplementation(() => replaceCopy(PRACTICE, LATER_SECRET, allowed('staff-1')));
		await reload();
		expect(typed('intake:p1')).toEqual(TYPED);
	});

	it('gives nothing to another person who signs in in the tab', async () => {
		await signedInWith(allowed('staff-1'));
		keepTyped('intake:p1', TYPED);
		await isOnDisk();
		await forgetCopy();

		await signedInWith(allowed('staff-2'), { secret: LATER_SECRET });
		await reload();

		expect(typed('intake:p1')).toBeUndefined();
	});

	it('drops a copy that was still opening as the person left', async () => {
		await signedInWith(allowed('staff-1'));
		keepTyped('intake:p1', TYPED);
		await isOnDisk();
		forgetTypedForms();

		const opening = openTypedForms(hold);
		forgetTypedForms();
		await opening;

		expect(typed('intake:p1')).toBeUndefined();
	});
});

describe('a tab that was closed', () => {
	it('leaves its copy for a day, and other unsent work alone', async () => {
		await signedInWith(allowed('staff-1'));
		await didKeepUnsent('typed:old', { at: Date.now() - CLOSED_TAB_MS - 1, forms: {} });
		await didKeepUnsent('typed:recent', { at: Date.now(), forms: {} });
		await didKeepUnsent('write:1', { at: 0 });

		await settleTypedForms();

		const rows = await rawRows('unsent');
		expect(rows.map(({ id }) => id)).toEqual(['typed:recent', 'write:1']);
	});
});
