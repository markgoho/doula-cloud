/*
 * What a Staff member has typed and not yet sent, kept so a reload of the tab
 * gives it back (ADR-0059, positions 4 and 6). It holds Client fields, so it is
 * on the device only through `deviceStore.ts`: encrypted under the person's own
 * key, deleted at sign-out, and unreadable once the session ends until the same
 * person signs in again.
 *
 * A form reads and writes `typed` and `keepTyped` at once, in memory. The
 * Practice layout opens the tab's copy before any form is drawn. The tab itself
 * keeps one random name for its copy and nothing typed.
 *
 * The Client portal does not use this: there a form keeps what was typed in
 * memory, through a failed send only.
 */
import { deviceSecret, didKeepUnsent, forgetUnsent, readUnsent, unsentIds } from './deviceStore.js';

const TAB = 'doulacloud-tab';
const KIND = 'typed:';

/**
How long the copy of a tab that was closed stands before it is deleted.
*/
export const CLOSED_TAB_MS = 24 * 60 * 60 * 1000;

interface TabCopy {
	at: number;
	forms: Record<string, string>;
}

const forms = new Map<string, string>();
const state: {
	tab?: string | undefined;
	opening?: Promise<void> | undefined;
	saving?: Promise<void> | undefined;
	isUnsaved: boolean;
	/**
	 * Forms written or dropped before the tab's copy was open, which it must not undo.
	 */
	touched?: Set<string> | undefined;
} = { isUnsaved: false, touched: new Set() };

function tabNamed(): string | undefined {
	if (state.tab !== undefined) return state.tab;
	try {
		state.tab = sessionStorage.getItem(TAB) ?? undefined;
	} catch {
		// Nothing outlives a reload in this browser; the form still works.
	}
	return state.tab;
}

function nameTab(): string {
	const named = tabNamed();
	if (named !== undefined) return named;
	const tab = crypto.randomUUID();
	state.tab = tab;
	try {
		sessionStorage.setItem(TAB, tab);
	} catch {
		// As above.
	}
	return tab;
}

/**
What was typed under that name, if anything was.
*/
export function typed<T>(name: string): T | undefined {
	const text = forms.get(name);
	return text === undefined ? undefined : (JSON.parse(text) as T);
}

/**
Keeps what a form holds now. The name says which form and which record's id,
never anything about a person.
*/
export function keepTyped(name: string, value: unknown): void {
	const text = JSON.stringify(value);
	state.touched?.add(name);
	if (forms.get(name) === text) return;
	forms.set(name, text);
	save();
}

/**
Drops what a form held: it was sent, or left on purpose.
*/
export function forgetTyped(name: string): void {
	state.touched?.add(name);
	if (forms.delete(name)) save();
}

function save(): void {
	state.isUnsaved = true;
	state.saving ??= saveLatest();
}

/*
 * One write at a time, each of all the tab holds, so the last to land is the
 * last typed. Refused, as before the device's first sync, it waits for
 * `settleTypedForms`.
 */
async function saveLatest(): Promise<void> {
	await state.opening;
	while (state.isUnsaved) {
		state.isUnsaved = false;
		if (await didSaveTab()) continue;
		state.isUnsaved = forms.size > 0;
		break;
	}
	state.saving = undefined;
}

async function didSaveTab(): Promise<boolean> {
	if (forms.size > 0) {
		return didKeepUnsent(KIND + nameTab(), { at: Date.now(), forms: Object.fromEntries(forms) } satisfies TabCopy);
	}
	const tab = tabNamed();
	if (tab !== undefined) await forgetUnsent([KIND + tab]);
	return true;
}

/**
Opens what this tab held before a reload, once. `hold` makes the live session the
device's holder, and is asked for only where the copy is here and does not open:
the person signed in again and nothing has synced since. Without it, as on a page
of no Practice, such a copy waits for the next page that has one.
*/
export function openTypedForms(hold?: () => Promise<void>): Promise<void> {
	state.opening ??= open(hold);
	return state.opening;
}

async function open(hold?: () => Promise<void>): Promise<void> {
	const { touched } = state;
	const tab = tabNamed();
	if (tab !== undefined && deviceSecret() !== undefined) {
		const id = KIND + tab;
		let copy = await readUnsent<TabCopy>(id);
		if (copy === undefined) {
			const here = await unsentIds(id);
			if (here.length > 0) {
				if (hold === undefined) {
					state.opening = undefined;
					return;
				}
				await hold();
				copy = await readUnsent<TabCopy>(id);
			}
		}
		// Forgotten while it was being read: it is the last person's.
		if (state.touched !== touched) return;
		const before = Object.entries(copy?.value.forms ?? {});
		for (const [name, text] of before) if (!touched?.has(name)) forms.set(name, text);
	}
	state.touched = undefined;
}

/**
Run after each sync: saves what could not be saved before it, and deletes what
closed tabs left behind.
*/
export async function settleTypedForms(): Promise<void> {
	if (state.isUnsaved) save();
	await state.saving;
	const own = KIND + (tabNamed() ?? '');
	const ids = await unsentIds(KIND);
	for (const id of ids) {
		if (id === own) continue;
		const copy = await readUnsent<TabCopy>(id);
		if (copy !== undefined && Date.now() - copy.value.at > CLOSED_TAB_MS) await forgetUnsent([id]);
	}
}

/**
Forgets everything typed in this tab, in memory. What the device keeps goes with
`forgetAtSignOut`, or waits for the same person after a session that timed out.
*/
export function forgetTypedForms(): void {
	forms.clear();
	state.isUnsaved = false;
	state.tab = undefined;
	state.opening = undefined;
	state.touched = new Set();
}
