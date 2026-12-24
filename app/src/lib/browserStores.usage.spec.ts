import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { globFiles } from './globFiles';

/*
 * #1930 (ADR-0059, position 4): Client data is kept on a device by one module,
 * `deviceStore.ts`, which encrypts it and deletes it. Any other file that names a
 * browser store fails here until this list says what it keeps and why that is not
 * a Client's.
 */
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

const STORE = /\b(localStorage|sessionStorage|indexedDB|caches|cookieStore)\b|\bdocument\.(cookie)\b|\bnavigator\.(storage)\b/g;
const STORE_LIBRARY = /from ['"](?:idb|idb-keyval|dexie|localforage)['"]/;

const ONE_TAB = 'sessionStorage, for one tab until it closes; Client fields in it are #1934';

const ALLOWED: Record<string, string> = {
	'app/src/lib/deviceStore.ts: indexedDB': 'the one store of Client data',
	'app/src/lib/deviceStore.ts: cookie': "reads and drops the device secret, the store's key",
	'app/src/lib/lastDoor.ts: localStorage': 'which of the two sign-in doors was last used',
	'app/src/lib/navFolded.ts: localStorage': 'whether the nav is folded',
	'app/src/lib/staffPush.ts: localStorage': 'that a Staff member turned notifications off, or closed the offer of them, on this device',
	'app/src/lib/appShell.ts: caches': "the app's own files, never an answer from the BFF",
	'app/src/service-worker/index.ts: caches': "hands appShell.ts the worker's caches",
	'app/src/lib/versionSkew.ts: sessionStorage': 'when the tab last reloaded for a new version',
	'app/src/lib/emailedLink.svelte.ts: sessionStorage': "an emailed link's own token, for a reload of its page",
	'app/src/lib/emailedLink.testing.ts: sessionStorage': 'a spec helper',
	'app/src/routes/(signed-out)/signup/signupJourney.svelte.ts: sessionStorage': 'what a person signing up typed about themselves',
	'app/src/lib/engagementRequest.ts: sessionStorage': 'the address to come back to after buying Credits',
	'app/src/lib/intakeDraft.svelte.ts: sessionStorage': ONE_TAB,
	'app/src/lib/editMergeDraft.svelte.ts: sessionStorage': ONE_TAB,
	'app/src/lib/cannotBeReachedDraft.svelte.ts: sessionStorage': ONE_TAB,
	'app/src/routes/practices/[practiceId]/clients/[clientId]/engagement-requests/new/+page.svelte: sessionStorage': ONE_TAB
};

const withoutComments = (source: string) =>
	source
		.replaceAll(/\/\*[\s\S]*?\*\//g, '')
		.replaceAll(/<!--[\s\S]*?-->/g, '')
		.replaceAll(/(?:^|\s)\/\/.*$/gm, '');

const storesIn = (source: string) =>
	withoutComments(source)
		.matchAll(STORE)
		.map(([, named, cookie, storage]) => named ?? cookie ?? storage)
		.toArray();

const files = globFiles('app/src/**/*.{svelte,ts}', { cwd: repoRoot }).filter(
	(file) => !file.includes('.spec.') && !file.startsWith('app/src/testing/')
);
const sourceOf = (file: string) => readFileSync(`${repoRoot}${file}`, 'utf8');
const found = files.flatMap((file) => storesIn(sourceOf(file)).map((store) => `${file}: ${store}`));

describe('Client data is kept on a device by one module', () => {
	it('reads the whole app', () => {
		expect(files.length).toBeGreaterThan(500);
	});

	it('finds only the stores named here, and every one of them', () => {
		expect(new Set(found)).toEqual(new Set(Object.keys(ALLOWED)));
	});

	it('finds none in the Client portal', () => {
		expect(found.filter((each) => each.startsWith('app/src/routes/portal/'))).toEqual([]);
	});

	it('finds no library that would keep it instead', () => {
		expect(files.filter((file) => STORE_LIBRARY.test(sourceOf(file)))).toEqual([]);
	});

	it('finds each way of naming one, and leaves a comment alone', () => {
		expect(storesIn("localStorage.setItem('a', b)")).toEqual(['localStorage']);
		expect(storesIn("globalThis.indexedDB.open('a')")).toEqual(['indexedDB']);
		expect(storesIn('document.cookie = a')).toEqual(['cookie']);
		expect(storesIn('navigator.storage.getDirectory()')).toEqual(['storage']);
		expect(storesIn('await caches.open(a); await cookieStore.set(a)')).toEqual(['caches', 'cookieStore']);
		expect(storesIn('// localStorage\n/* indexedDB */ const a = 1;')).toEqual([]);
	});
});
