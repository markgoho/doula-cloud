/*
 * Whether the Staff nav is folded to its icons on this device (ADR-0077,
 * #3612). It is a preference of the device, not of the account, so it lives
 * here and not on the BFF.
 *
 * Storage can be absent or throw (a private window, blocked site data), so
 * every read and write is guarded and a failure means the nav is open. The
 * shell reads it once while it is created, before the nav's first paint, so
 * the nav is never drawn open and then folded.
 */
export interface NavStorage {
	getItem(key: string): string | null | undefined;
	setItem(key: string, value: string): void;
}

const KEY = 'doulacloud.navFolded';

export function isNavFolded(storage: () => NavStorage = () => localStorage): boolean {
	try {
		return storage().getItem(KEY) === '1';
	} catch {
		return false;
	}
}

export function rememberNavFolded(isFolded: boolean, storage: () => NavStorage = () => localStorage): void {
	try {
		storage().setItem(KEY, isFolded ? '1' : '0');
	} catch {
		// A device that cannot store simply opens the nav next time.
	}
}
