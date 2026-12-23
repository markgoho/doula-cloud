/*
 * What a spec needs to stand where the BFF and the browser stand: the cookie the
 * BFF sets, and the rows as they are on the disk, read without the store.
 */
import { type AllowedCopy, ENGAGEMENT_ROW, deviceSecret, keepRows, replaceCopy } from '#lib/deviceStore.js';

export const PRACTICE = 'practice-1';
export const SECRET = 'A'.repeat(43);
export const LATER_SECRET = 'B'.repeat(43);
export const CLIENT_NAME = 'Millie Boyd';
export { ENGAGEMENT_ROW } from '#lib/deviceStore.js';

export function giveSecret(value: string): void {
	// eslint-disable-next-line unicorn/no-document-cookie -- the cookie the BFF sets, set here in its place
	document.cookie = `__Host-device=${value}; Path=/; Secure; SameSite=Strict`;
}

/**
What the browser does when the session's time is up.
*/
export function expireSecret(): void {
	// eslint-disable-next-line unicorn/no-document-cookie -- the browser's own expiry, made to happen now
	document.cookie = '__Host-device=; Path=/; Secure; Max-Age=0';
}

const asBase64 = (text: string) => btoa(text.repeat(32).slice(0, 32));

export function allowed(staffId: string, ...engagementIds: string[]): AllowedCopy {
	return {
		staffId,
		unsentKey: asBase64(staffId),
		engagements: engagementIds.map((engagementId) => ({ engagementId, clientId: 'client-1', clientName: CLIENT_NAME }))
	};
}

/**
Signs in as that person and keeps what the BFF would answer.
*/
export async function signedInWith(
	copy: AllowedCopy,
	{ secret = SECRET, practiceId = PRACTICE }: { secret?: string; practiceId?: string } = {}
): Promise<void> {
	giveSecret(secret);
	await replaceCopy(practiceId, deviceSecret()!, copy);
}

/**
Keeps one row as if it had just been read, and says whether it was kept.
*/
export async function didKeep(
	practiceId: string,
	engagementId: string,
	name: string,
	value: unknown,
	at = Date.now()
): Promise<boolean> {
	const refused = await keepRows(practiceId, [{ engagementId, name, value }], { at, secret: deviceSecret() ?? '' });
	return refused.length === 0;
}

interface Answering {
	readonly result: unknown;
	readonly error: DOMException | null;
	addEventListener(type: 'success' | 'error', listener: () => void): void;
}

function settled<T>(request: Answering): Promise<T> {
	return new Promise((resolve, reject) => {
		request.addEventListener('success', () => resolve(request.result as T));
		request.addEventListener('error', () => reject(new Error('refused', { cause: request.error })));
	});
}

export async function hasDatabase(): Promise<boolean> {
	const databases = await indexedDB.databases();
	return databases.some(({ name }) => name === 'doulacloud-device');
}

export async function rawRows(store: 'holder' | 'kept' | 'unsent'): Promise<Record<string, unknown>[]> {
	if (!(await hasDatabase())) return [];
	const database = await settled<IDBDatabase>(indexedDB.open('doulacloud-device'));
	try {
		return await settled<Record<string, unknown>[]>(database.transaction(store).objectStore(store).getAll());
	} finally {
		database.close();
	}
}

export async function engagementsKept(): Promise<unknown[]> {
	const rows = await rawRows('kept');
	return rows.filter(({ name }) => name === ENGAGEMENT_ROW).map(({ engagementId }) => engagementId);
}

/**
Writes one row past the store, as someone with the disk could.
*/
export async function writeRaw(store: 'kept' | 'unsent', row: Record<string, unknown>): Promise<void> {
	const database = await settled<IDBDatabase>(indexedDB.open('doulacloud-device'));
	await settled(database.transaction(store, 'readwrite').objectStore(store).put(row));
	database.close();
}

/**
Every byte and every string of every row, as one text.
*/
export async function everythingOnDisk(): Promise<string> {
	const rows = [...(await rawRows('holder')), ...(await rawRows('kept')), ...(await rawRows('unsent'))];
	const textOf = (value: unknown): string => {
		if (value instanceof ArrayBuffer) return new TextDecoder('latin1').decode(value);
		if (ArrayBuffer.isView(value)) return new TextDecoder('latin1').decode(value);
		if (typeof value === 'object' && value !== null) return Object.entries(value).map(([key, each]) => `${key} ${textOf(each)}`).join('\n');
		return String(value);
	};
	return rows.map((row) => textOf(row)).join('\n');
}

export async function emptyDevice(): Promise<void> {
	expireSecret();
	await settled(indexedDB.deleteDatabase('doulacloud-device'));
}
