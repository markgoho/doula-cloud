import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	deviceSecret,
	forgetAtSignOut,
	forgetCopy,
	forgetEndedCopy,
	forgetPractice,
	didKeepUnsent,
	forgetRows,
	keepRows,
	PRACTICE_ROWS,
	readKept,
	readRows,
	practicesKept,
	replaceCopy,
	readUnsent
} from './deviceStore.js';
import {
	CLIENT_NAME,
	ENGAGEMENT_ROW,
	LATER_SECRET,
	PRACTICE,
	SECRET,
	allowed,
	didKeep,
	emptyDevice,
	engagementsKept,
	everythingOnDisk,
	expireSecret,
	giveSecret,
	hasDatabase,
	rawRows,
	signedInWith,
	writeRaw
} from '#testing/deviceStore.js';

const NOTE = 'Prefers calls after nine';
const address = location.href;

const base = (engagementId: string, practiceId = PRACTICE) => readKept(practiceId, engagementId, ENGAGEMENT_ROW);

beforeEach(emptyDevice);

afterEach(async () => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	history.replaceState(history.state, '', address);
	await emptyDevice();
});

describe('what is on the disk', () => {
	it('shows no name and no note, and the live session reads both', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		expect(await didKeep(PRACTICE, 'e-1', 'note', { text: NOTE })).toBe(true);
		expect(await didKeepUnsent('draft-1', { text: NOTE })).toBe(true);

		const disk = await everythingOnDisk();

		expect(disk).toContain('e-1');
		expect(disk).not.toContain('Millie');
		expect(disk).not.toContain('Boyd');
		expect(disk).not.toContain('nine');
		expect(disk).not.toContain(SECRET);
		expect(disk).not.toContain(allowed('staff-1').unsentKey);
		expect(await base('e-1')).toMatchObject({ value: { engagementId: 'e-1', clientId: 'client-1', clientName: CLIENT_NAME } });
		expect(await readKept(PRACTICE, 'e-1', 'note')).toMatchObject({ value: { text: NOTE } });
		expect(await readUnsent('draft-1')).toMatchObject({ value: { text: NOTE } });
	});

	it('keeps no key: every row is a name, an iv and sealed bytes', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));

		const [holder] = await rawRows('holder');
		const [row] = await rawRows('kept');

		expect(Object.keys(holder!).toSorted((a, b) => a.localeCompare(b))).toEqual(['id', 'session', 'staffId', 'unsentKey']);
		expect(Object.keys(row!).toSorted((a, b) => a.localeCompare(b))).toEqual([
			'data',
			'engagementId',
			'iv',
			'name',
			'practiceId',
			'staffId'
		]);
	});

	it('does not open one row as another', async () => {
		await signedInWith(allowed('staff-1', 'e-1', 'e-2'));
		const rows = await rawRows('kept');

		await writeRaw('kept', { ...rows[0], engagementId: 'e-2' });

		expect(await base('e-1')).toBeDefined();
		expect(await base('e-2')).toBeUndefined();
	});
});

describe('the session ends by itself', () => {
	it.each([
		['once the browser drops the secret', expireSecret],
		["under another session's secret", () => giveSecret(LATER_SECRET)]
	])('cannot be read %s, with every row still there', async (_, change) => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await didKeepUnsent('draft-1', NOTE);

		change();

		expect(await engagementsKept()).toEqual(['e-1']);
		expect(await base('e-1')).toBeUndefined();
		expect(await readUnsent('draft-1')).toBeUndefined();
		expect(await didKeep(PRACTICE, 'e-1', 'note', NOTE)).toBe(false);
		expect(await didKeepUnsent('draft-2', NOTE)).toBe(false);
	});

	it('keeps nothing that was being kept unsent as the secret expired', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
		vi.spyOn(crypto.subtle, 'encrypt').mockImplementationOnce((...parameters) => {
			expireSecret();
			return encrypt(...parameters);
		});

		expect(await didKeepUnsent('draft-1', NOTE)).toBe(false);
	});

	it('is deleted at the next open, with no request made', async () => {
		const fetched = vi.spyOn(globalThis, 'fetch');
		await signedInWith(allowed('staff-1', 'e-1'));
		await didKeepUnsent('draft-1', NOTE);
		expireSecret();

		await forgetEndedCopy();

		expect(await rawRows('kept')).toEqual([]);
		expect(await rawRows('holder')).toEqual([]);
		expect(await rawRows('unsent')).toHaveLength(1);
		expect(fetched).not.toHaveBeenCalled();
	});

	it('is deleted at the next open under a new session too, and a live one is left alone', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));

		await forgetEndedCopy();
		expect(await engagementsKept()).toEqual(['e-1']);

		giveSecret(LATER_SECRET);
		await forgetEndedCopy();
		expect(await engagementsKept()).toEqual([]);
	});

	it('is deleted where the app learns of it, and what was not sent waits for the same person', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await didKeepUnsent('draft-1', NOTE);

		const forgotten = forgetCopy();
		expect(deviceSecret()).toBeUndefined();
		await forgotten;

		expect(await rawRows('kept')).toEqual([]);
		expect(await readUnsent('draft-1')).toBeUndefined();

		await signedInWith(allowed('staff-2'), { secret: LATER_SECRET });
		expect(await readUnsent('draft-1')).toBeUndefined();

		await signedInWith(allowed('staff-1'), { secret: 'C'.repeat(43) });
		expect(await readUnsent('draft-1')).toMatchObject({ value: NOTE });
	});
});

describe('signing out', () => {
	it('deletes everything this person kept and had not sent', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await didKeepUnsent('draft-1', NOTE);

		await forgetAtSignOut(SECRET);

		expect(deviceSecret()).toBeUndefined();
		expect(await rawRows('holder')).toEqual([]);
		expect(await rawRows('kept')).toEqual([]);
		expect(await rawRows('unsent')).toEqual([]);
	});

	it.each([
		['by someone with no copy here', undefined],
		['by a session that kept nothing here', LATER_SECRET],
		['with a secret that is not one', '!']
	])('%s leaves what another person has not sent', async (_, secret) => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await didKeepUnsent('draft-1', NOTE);

		await forgetAtSignOut(secret);

		expect(await rawRows('kept')).toEqual([]);
		expect(await rawRows('unsent')).toHaveLength(1);
	});

	it('cannot be undone by an answer that was already on its way', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));

		await Promise.all([forgetAtSignOut(SECRET), replaceCopy(PRACTICE, SECRET, allowed('staff-1', 'e-1'))]);

		expect(await rawRows('kept')).toEqual([]);
		expect(await rawRows('holder')).toEqual([]);
	});

	it('is not written over by an answer whose turn comes just after it', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		const count = vi.spyOn(IDBObjectStore.prototype, 'count').mockImplementationOnce(function (this: IDBObjectStore) {
			expireSecret();
			return this.count();
		});

		await replaceCopy(PRACTICE, SECRET, allowed('staff-1', 'e-1', 'e-2'));

		expect(count).toHaveBeenCalled();
		expect(await engagementsKept()).toEqual(['e-1']);
	});

	it('leaves nothing that was being kept unsent as it happened', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
		vi.spyOn(crypto.subtle, 'encrypt').mockImplementationOnce(async (...parameters) => {
			await forgetAtSignOut(SECRET);
			return encrypt(...parameters);
		});

		expect(await didKeepUnsent('draft-1', NOTE)).toBe(false);
		expect(await rawRows('unsent')).toEqual([]);
	});

	it('stopped half way, leaves nothing readable, and the next open finishes it', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		vi.spyOn(IDBObjectStore.prototype, 'clear').mockImplementationOnce(function (this: IDBObjectStore) {
			this.transaction.abort();
			throw new Error('the browser closed');
		});

		await forgetAtSignOut(SECRET);
		expect(await engagementsKept()).toEqual(['e-1']);
		expect(await base('e-1')).toBeUndefined();

		await forgetEndedCopy();
		expect(await engagementsKept()).toEqual([]);
	});
});

describe('what the BFF allows', () => {
	it('deletes everything kept about an Engagement the answer no longer names', async () => {
		await signedInWith(allowed('staff-1', 'e-1', 'e-2'));
		await didKeep(PRACTICE, 'e-1', 'note', NOTE);

		await replaceCopy(PRACTICE, SECRET, allowed('staff-1', 'e-2'));

		expect(await engagementsKept()).toEqual(['e-2']);
	});

	it('keeps what else was kept about one it still names', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await didKeep(PRACTICE, 'e-1', 'note', NOTE);

		await replaceCopy(PRACTICE, SECRET, allowed('staff-1', 'e-1'));

		expect(await readKept(PRACTICE, 'e-1', 'note')).toMatchObject({ value: NOTE });
	});

	it('keeps nothing for a person on no Engagement, and refuses to be given any', async () => {
		await signedInWith(allowed('staff-owner'));

		expect(await didKeep(PRACTICE, 'e-1', 'note', NOTE)).toBe(false);
		expect(await rawRows('kept')).toEqual([]);
	});

	it("deletes the first person's copy when a second signs in, who never reads it", async () => {
		await signedInWith(allowed('staff-1', 'e-1'));

		await signedInWith(allowed('staff-2', 'e-2'), { secret: LATER_SECRET });

		expect(await base('e-1')).toBeUndefined();
		expect(await engagementsKept()).toEqual(['e-2']);
	});

	it('makes the deletions even where there is no room to keep the rest', async () => {
		await signedInWith(allowed('staff-1', 'e-1', 'e-2'));
		vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
			throw new DOMException('full', 'QuotaExceededError');
		});

		await replaceCopy(PRACTICE, SECRET, allowed('staff-1', 'e-2'));

		expect(await engagementsKept()).toEqual(['e-2']);
	});

	it('deletes one Practice and leaves the other', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await signedInWith(allowed('staff-1', 'e-2'), { practiceId: 'practice-2' });
		expect(await practicesKept()).toEqual([PRACTICE, 'practice-2']);

		await forgetPractice(PRACTICE);

		expect(await practicesKept()).toEqual(['practice-2']);
		expect(await base('e-2', 'practice-2')).toBeDefined();
	});
});

const practiceRow = () => readKept(PRACTICE, PRACTICE_ROWS, 'session');

describe('rows about the Practice and the person', () => {
	it('are kept beside an Engagement and refused without one', async () => {
		await signedInWith(allowed('staff-1'));
		expect(await didKeep(PRACTICE, PRACTICE_ROWS, 'session', NOTE)).toBe(false);

		await replaceCopy(PRACTICE, SECRET, allowed('staff-1', 'e-1'));
		expect(await didKeep(PRACTICE, PRACTICE_ROWS, 'session', NOTE)).toBe(true);
		expect(await practiceRow()).toMatchObject({ value: NOTE });
	});

	it('outlive one Engagement and go with the last', async () => {
		await signedInWith(allowed('staff-1', 'e-1', 'e-2'));
		await didKeep(PRACTICE, PRACTICE_ROWS, 'session', NOTE);

		await replaceCopy(PRACTICE, SECRET, allowed('staff-1', 'e-2'));
		expect(await practiceRow()).toBeDefined();

		await replaceCopy(PRACTICE, SECRET, allowed('staff-1'));
		expect(await rawRows('kept')).toEqual([]);
	});

	it('go with the Practice, and with the session', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await didKeep(PRACTICE, PRACTICE_ROWS, 'session', NOTE);
		await forgetPractice(PRACTICE);
		expect(await rawRows('kept')).toEqual([]);

		await signedInWith(allowed('staff-1', 'e-1'));
		await didKeep(PRACTICE, PRACTICE_ROWS, 'session', NOTE);
		await forgetCopy();
		expect(await rawRows('kept')).toEqual([]);
	});
});

describe('one row at a time', () => {
	it('keeps the newer of two answers, whichever lands last', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		await didKeep(PRACTICE, 'e-1', 'note', 'asked second', 2000);

		await didKeep(PRACTICE, 'e-1', 'note', 'asked first', 1000);

		expect(await readKept(PRACTICE, 'e-1', 'note')).toEqual({ value: 'asked second', at: 2000 });
	});

	it('keeps nothing for a session that has been replaced since it asked', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));

		const refused = await keepRows(PRACTICE, [{ engagementId: 'e-1', name: 'note', value: NOTE }], { at: 1, secret: LATER_SECRET });

		expect(refused).toHaveLength(1);
		expect(await readKept(PRACTICE, 'e-1', 'note')).toBeUndefined();
	});

	it('keeps nothing when the session ends while the row is on its way', async () => {
		await signedInWith(allowed('staff-1', 'e-1'));
		vi.spyOn(IDBKeyRange, 'bound').mockImplementationOnce(() => {
			expireSecret();
			return IDBKeyRange.lowerBound(['']);
		});

		expect(await didKeep(PRACTICE, 'e-1', 'note', NOTE)).toBe(false);
	});

	it('reads every row of a name, and forgets one row or a whole Engagement', async () => {
		await signedInWith(allowed('staff-1', 'e-1', 'e-2'));
		await didKeep(PRACTICE, 'e-1', 'note', 'first');
		await didKeep(PRACTICE, 'e-2', 'note', 'second');
		const notes = async () => {
			const rows = await readRows(PRACTICE, 'note');
			return rows.map(({ engagementId, value }) => [engagementId, value]);
		};
		expect(await notes()).toEqual([['e-1', 'first'], ['e-2', 'second']]);

		await forgetRows(PRACTICE, 'e-1', 'note');
		expect(await notes()).toEqual([['e-2', 'second']]);
		expect(await engagementsKept()).toEqual(['e-1', 'e-2']);

		await forgetRows(PRACTICE, 'e-2');
		expect(await notes()).toEqual([]);
		expect(await engagementsKept()).toEqual(['e-1']);
	});
});

describe('where nothing is kept', () => {
	it('is the Client portal, whatever is asked', async () => {
		giveSecret(SECRET);
		history.replaceState(history.state, '', '/portal/engagements/e-1');

		await replaceCopy(PRACTICE, SECRET, allowed('staff-1', 'e-1'));

		expect(deviceSecret()).toBeUndefined();
		expect(await didKeep(PRACTICE, 'e-1', 'note', NOTE)).toBe(false);
		expect(await didKeepUnsent('draft-1', NOTE)).toBe(false);
		expect(await hasDatabase()).toBe(false);
	});

	it('is a visitor who never signed in: no database is made', async () => {
		await forgetEndedCopy();
		await forgetCopy();
		await forgetAtSignOut(undefined);
		await forgetPractice(PRACTICE);

		expect(await practicesKept()).toEqual([]);
		expect(await hasDatabase()).toBe(false);
	});

	it('is a browser that refuses IndexedDB, and nothing throws', async () => {
		giveSecret(SECRET);
		vi.spyOn(indexedDB, 'open').mockImplementation(() => {
			throw new DOMException('refused', 'SecurityError');
		});

		await replaceCopy(PRACTICE, SECRET, allowed('staff-1', 'e-1'));

		expect(await base('e-1')).toBeUndefined();
		expect(await didKeep(PRACTICE, 'e-1', 'note', NOTE)).toBe(false);
		expect(await didKeepUnsent('draft-1', NOTE)).toBe(false);
		expect(await practicesKept()).toEqual([]);
		expect(await readRows(PRACTICE, 'note')).toEqual([]);
		await forgetEndedCopy();
		await forgetPractice(PRACTICE);
		await forgetAtSignOut(SECRET);
		expect(deviceSecret()).toBeUndefined();
	});

	it('is a database this version cannot open', async () => {
		const { promise, resolve } = Promise.withResolvers<void>();
		const newer = indexedDB.open('doulacloud-device', 2);
		newer.addEventListener('success', () => {
			newer.result.close();
			resolve();
		});
		await promise;

		await signedInWith(allowed('staff-1', 'e-1'));

		expect(await base('e-1')).toBeUndefined();
	});

	it('is a session whose secret came back empty', () => {
		giveSecret('');

		expect(deviceSecret()).toBeUndefined();
	});
});
