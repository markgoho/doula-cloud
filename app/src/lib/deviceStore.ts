/*
 * The one place that keeps Client data on the device (ADR-0059, position 4,
 * amended for #1930, which has the threat model). `browserStores.usage.spec.ts`
 * fails the build on another.
 *
 * What is kept to read (`kept`) is encrypted under a key made from the session's
 * device secret. The secret is in a cookie the BFF sends beside the session
 * cookie with the same lifetime, so the browser itself drops it when the session
 * ends, with no signal and no code of ours running. The key is made for each use
 * and never stored, so a tab left open has nothing to read with once the cookie
 * is gone.
 *
 * What waits to be sent (`unsent`, for #1933) is encrypted under a key that is
 * the person's and not the session's. The BFF gives it to each of their sessions,
 * and here it is held only encrypted under the session's key.
 *
 * Every removal drops the secret first and the rows after, in one transaction:
 * stopped half way, what is left cannot be read, and the next open removes it.
 * A browser that refuses any of this keeps nothing, and the app goes on as if
 * there were no copy.
 */

const DATABASE = 'doulacloud-device';
const SECRET_COOKIE = '__Host-device';
const HOLDER = 'holder';
const KEPT = 'kept';
const UNSENT = 'unsent';

interface Sealed {
	iv: Uint8Array<ArrayBuffer>;
	data: ArrayBuffer;
}

interface Holder {
	id: typeof HOLDER;
	staffId: string;
	session: string;
	unsentKey: Sealed;
}

interface KeptRow extends Sealed {
	staffId: string;
	practiceId: string;
	engagementId: string;
	name: string;
}

interface UnsentRow extends Sealed {
	staffId: string;
	id: string;
}

interface SessionKeys {
	key: CryptoKey;
	/**
	 * Says which session's rows are in the store, and gives nothing of its key.
	 */
	session: string;
}

/**
What the BFF says this person's device may keep of one Practice.
*/
export interface AllowedCopy {
	staffId: string;
	unsentKey: string;
	engagements: readonly { engagementId: string }[];
}

/**
The name of the row each Engagement in the BFF's answer is kept under.
*/
export const ENGAGEMENT_ROW = 'engagement';

/**
The live Staff session's device secret, or undefined once the session has ended
and on the Client portal, which keeps nothing.
*/
export function deviceSecret(): string | undefined {
	try {
		if (location.pathname.startsWith('/portal')) return undefined;
		const cookie = document.cookie.split('; ').find((each) => each.startsWith(`${SECRET_COOKIE}=`));
		return cookie?.slice(SECRET_COOKIE.length + 1) || undefined;
	} catch {
		return undefined;
	}
}

function dropSecret(): void {
	// eslint-disable-next-line unicorn/no-document-cookie -- synchronous on purpose: nothing may run between the session's end and this
	document.cookie = `${SECRET_COOKIE}=; Max-Age=0; Path=/; Secure; SameSite=Strict`;
}

async function orNothing<T>(work: () => Promise<T | undefined>): Promise<T | undefined> {
	try {
		return await work();
	} catch {
		return undefined;
	}
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
	const standard = text.replaceAll('-', '+').replaceAll('_', '/');
	return Uint8Array.from(atob(standard), (character) => character.codePointAt(0)!);
}

function hkdf(purpose: string): HkdfParams {
	return { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode(purpose) };
}

async function keysFrom(secret: string, purpose: string): Promise<SessionKeys> {
	const material = await crypto.subtle.importKey('raw', fromBase64(secret), 'HKDF', false, ['deriveKey', 'deriveBits']);
	const [key, bits] = await Promise.all([
		crypto.subtle.deriveKey(hkdf(`${purpose} key`), material, { name: 'AES-GCM', length: 256 }, false, [
			'encrypt',
			'decrypt'
		]),
		crypto.subtle.deriveBits(hkdf(`${purpose} name`), material, 128)
	]);
	return { key, session: new Uint8Array(bits).join('.') };
}

const sessionKeys = (secret: string) => keysFrom(secret, 'read copy');

/*
 * `place` is where the row is, checked again as it is opened, so one row's bytes
 * do not open as another's.
 */
async function seal(key: CryptoKey, place: readonly string[], value: unknown): Promise<Sealed> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const additionalData = new TextEncoder().encode(JSON.stringify(place));
	const plain = new TextEncoder().encode(JSON.stringify(value));
	return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, plain) };
}

async function unseal<T>(key: CryptoKey, place: readonly string[], { iv, data }: Sealed): Promise<{ value: T }> {
	const additionalData = new TextEncoder().encode(JSON.stringify(place));
	const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, key, data);
	return { value: JSON.parse(new TextDecoder().decode(plain)) as T };
}

const placeOf = (row: Omit<KeptRow, keyof Sealed>) => [row.staffId, row.practiceId, row.engagementId, row.name];
const unsentPlace = (staffId: string, id: string) => ['unsent', staffId, id];
const unsentKeyPlace = (staffId: string) => ['unsent key', staffId];

/*
 * An array sorts after every string, so this is every key that starts with these.
 */
const startingWith = (...parts: string[]) => IDBKeyRange.bound(parts, [...parts, []]);

interface Answering {
	readonly result: unknown;
	readonly error: DOMException | null;
	addEventListener(type: 'success' | 'error', listener: () => void): void;
}

function answerTo<T>(request: Answering): Promise<T> {
	const { promise, resolve, reject } = Promise.withResolvers<T>();
	request.addEventListener('success', () => resolve(request.result as T));
	request.addEventListener('error', () => reject(request.error!));
	return promise;
}

/*
 * Opening a database makes it. A removal must not, so that a visitor who never
 * signed in, and the portal, are left with no database at all.
 */
async function openDatabase(isMade: boolean): Promise<IDBDatabase | undefined> {
	const request = indexedDB.open(DATABASE, 1);
	const found = { isMissing: false };
	request.addEventListener('upgradeneeded', () => {
		if (!isMade) {
			found.isMissing = true;
			request.transaction!.abort();
			return;
		}
		request.result.createObjectStore(HOLDER, { keyPath: 'id' });
		request.result.createObjectStore(KEPT, { keyPath: ['staffId', 'practiceId', 'engagementId', 'name'] });
		request.result.createObjectStore(UNSENT, { keyPath: ['staffId', 'id'] });
	});
	try {
		return await answerTo<IDBDatabase>(request);
	} catch (error) {
		if (found.isMissing) return undefined;
		throw error;
	}
}

interface Stores {
	holder: IDBObjectStore;
	kept: IDBObjectStore;
	unsent: IDBObjectStore;
}

/*
 * One transaction over all three stores, so any two of these run one after the
 * other in every tab. `work` awaits nothing but its own requests.
 */
async function inOneTransaction<T>(
	{ isMade }: { isMade: boolean },
	work: (stores: Stores) => Promise<T>
): Promise<T | undefined> {
	const database = await openDatabase(isMade);
	if (database === undefined) return undefined;
	try {
		const transaction = database.transaction([HOLDER, KEPT, UNSENT], 'readwrite');
		const { promise: ended, resolve, reject } = Promise.withResolvers<void>();
		transaction.addEventListener('complete', () => resolve());
		transaction.addEventListener('abort', () => reject(new Error('nothing was kept', { cause: transaction.error })));
		const [result] = await Promise.all([
			work({
				holder: transaction.objectStore(HOLDER),
				kept: transaction.objectStore(KEPT),
				unsent: transaction.objectStore(UNSENT)
			}),
			ended
		]);
		return result;
	} finally {
		database.close();
	}
}

const holderIn = ({ holder }: Stores) => answerTo<Holder | undefined>(holder.get(HOLDER));

function clearCopy(stores: Stores): void {
	stores.holder.clear();
	stores.kept.clear();
}

/**
Makes the device's copy of one Practice what the BFF allows: every Engagement in
its answer is kept, and every row of any other is deleted. A row of an earlier
session, another person's or this person's own, is deleted with them. The
deletions are a transaction of their own, before the rest, so a device with no
room left still makes them.
*/
export async function replaceCopy(practiceId: string, secret: string, allowed: AllowedCopy): Promise<void> {
	await orNothing(async () => {
		const { key, session } = await sessionKeys(secret);
		const { staffId } = allowed;
		const unsentKey = await seal(key, unsentKeyPlace(staffId), allowed.unsentKey);
		const rows = await Promise.all(
			allowed.engagements.map(async (engagement): Promise<KeptRow> => {
				const row = { staffId, practiceId, engagementId: engagement.engagementId, name: ENGAGEMENT_ROW };
				return { ...row, ...(await seal(key, placeOf(row), engagement)) };
			})
		);
		const named = new Set(rows.map(({ engagementId }) => engagementId));
		await inOneTransaction({ isMade: false }, async (stores) => {
			const before = await holderIn(stores);
			if (deviceSecret() !== secret) return;
			if (before?.session !== session) {
				clearCopy(stores);
				return;
			}
			const keys = await answerTo<string[][]>(stores.kept.getAllKeys(startingWith(staffId, practiceId)));
			for (const each of keys) if (!named.has(each[2]!)) stores.kept.delete(each);
		});
		if (deviceSecret() !== secret) return;
		await inOneTransaction({ isMade: true }, async (stores) => {
			// Its turn has come once this answers, and only then is the check good.
			await answerTo(stores.holder.count());
			if (deviceSecret() !== secret) return;
			stores.holder.put({ id: HOLDER, staffId, session, unsentKey } satisfies Holder);
			for (const row of rows) stores.kept.put(row);
		});
	});
}

/**
Each Practice the device holds anything of.
*/
export async function practicesKept(): Promise<string[]> {
	const keys = await orNothing(() =>
		inOneTransaction({ isMade: false }, (stores) => answerTo<string[][]>(stores.kept.getAllKeys()))
	);
	return [...new Set(keys?.map(([, practiceId]) => practiceId!))];
}

interface CurrentHolder {
	secret: string;
	key: CryptoKey;
	holder: Holder;
}

/*
 * Who holds the device, for the live session only.
 */
async function currentHolder(): Promise<CurrentHolder | undefined> {
	const secret = deviceSecret();
	if (secret === undefined) return undefined;
	const { key, session } = await sessionKeys(secret);
	const holder = await inOneTransaction({ isMade: false }, holderIn);
	return holder?.session === session ? { secret, key, holder } : undefined;
}

/**
Keeps one more thing about an Engagement, under a name of its own, and says
whether it was kept. Refused for an Engagement the BFF's last answer did not name.
@knipignore the caller is #1931's
*/
export async function didKeep(practiceId: string, engagementId: string, name: string, value: unknown): Promise<boolean> {
	const isKept = await orNothing(async () => {
		const current = await currentHolder();
		if (current === undefined) return false;
		const row = { staffId: current.holder.staffId, practiceId, engagementId, name };
		const sealed = await seal(current.key, placeOf(row), value);
		return inOneTransaction({ isMade: false }, async ({ kept }) => {
			const named = await answerTo<number>(kept.count(placeOf({ ...row, name: ENGAGEMENT_ROW })));
			if (named === 0 || deviceSecret() !== current.secret) return false;
			kept.put({ ...row, ...sealed });
			return true;
		});
	});
	return isKept ?? false;
}

/**
What was kept under that name. Wrapped, so nothing found is not mistaken for a
value.
@knipignore the caller is #1931's
*/
export async function readKept<T>(
	practiceId: string,
	engagementId: string,
	name: string
): Promise<{ value: T } | undefined> {
	return orNothing(async () => {
		const current = await currentHolder();
		if (current === undefined) return;
		const place = placeOf({ staffId: current.holder.staffId, practiceId, engagementId, name });
		const row = await inOneTransaction({ isMade: false }, ({ kept }) => answerTo<KeptRow | undefined>(kept.get(place)));
		return row && unseal<T>(current.key, place, row);
	});
}

async function unsentKeyOf({ key, holder }: CurrentHolder): Promise<CryptoKey> {
	const { value } = await unseal<string>(key, unsentKeyPlace(holder.staffId), holder.unsentKey);
	const own = await keysFrom(value, 'unsent');
	return own.key;
}

/**
Keeps something this person wrote until it is sent, and says whether it was kept.
It outlives a session that times out, and opens only for the same person. The
queue itself is #1933's.
@knipignore the caller is #1933's
*/
export async function didKeepUnsent(id: string, value: unknown): Promise<boolean> {
	const isKept = await orNothing(async () => {
		const current = await currentHolder();
		if (current === undefined) return false;
		const { staffId } = current.holder;
		const sealed = await seal(await unsentKeyOf(current), unsentPlace(staffId, id), value);
		return inOneTransaction({ isMade: false }, async (stores) => {
			const holder = await holderIn(stores);
			if (holder?.session !== current.holder.session || deviceSecret() !== current.secret) return false;
			stores.unsent.put({ staffId, id, ...sealed } satisfies UnsentRow);
			return true;
		});
	});
	return isKept ?? false;
}

/**
What this person kept unsent under that id.
@knipignore the caller is #1933's
*/
export async function readUnsent<T>(id: string): Promise<{ value: T } | undefined> {
	return orNothing(async () => {
		const current = await currentHolder();
		if (current === undefined) return;
		const { staffId } = current.holder;
		const key = await unsentKeyOf(current);
		const row = await inOneTransaction({ isMade: false }, ({ unsent }) =>
			answerTo<UnsentRow | undefined>(unsent.get([staffId, id]))
		);
		return row && unseal<T>(key, unsentPlace(staffId, id), row);
	});
}

/**
Deletes everything of one Practice: it refused this person.
*/
export async function forgetPractice(practiceId: string): Promise<void> {
	await orNothing(() =>
		inOneTransaction({ isMade: false }, async (stores) => {
			const keys = await answerTo<string[][]>(stores.kept.getAllKeys());
			for (const key of keys) if (key[1] === practiceId) stores.kept.delete(key);
		})
	);
}

/**
The session ended by itself. What was kept to read cannot be read from the first
line on, and is then deleted. What waits to be sent stays, for the same person.
*/
export async function forgetCopy(): Promise<void> {
	await orNothing(async () => {
		dropSecret();
		await inOneTransaction({ isMade: false }, async (stores) => clearCopy(stores));
	});
}

/**
The person signed out: `forgetCopy`, and what they had not sent goes too. The
answer that ends a session drops its secret, so the caller reads `secret` before
it asks. Another person's unsent work, left by a session that timed out, stays.
*/
export async function forgetAtSignOut(secret: string | undefined): Promise<void> {
	await orNothing(async () => {
		dropSecret();
		const leaving = secret === undefined ? undefined : await orNothing(() => sessionKeys(secret));
		await inOneTransaction({ isMade: false }, async (stores) => {
			const holder = await holderIn(stores);
			if (holder && holder.session === leaving?.session) stores.unsent.delete(startingWith(holder.staffId));
			clearCopy(stores);
		});
	});
}

/**
Run as the app opens: deletes a copy whose session has ended, which needs no
signal, and finishes a removal that was interrupted.
*/
export async function forgetEndedCopy(): Promise<void> {
	await orNothing(async () => {
		const secret = deviceSecret();
		const live = secret === undefined ? undefined : await sessionKeys(secret);
		await inOneTransaction({ isMade: false }, async (stores) => {
			const holder = await holderIn(stores);
			if (live === undefined || holder?.session !== live.session) clearCopy(stores);
		});
	});
}
