/*
 * The Add a Client form somebody has not saved yet (#1715): kept by the
 * service, for that person alone, so a closed tab or another device loses
 * nothing. `intakeDraft.svelte.ts` holds the same form while it is open.
 */
import { apiFetch } from './api.js';
import type { ClientDraft as BffClientDraft } from './bff.generated.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';
import type { Fetcher } from './fetcher.js';
import { refusalError } from './formErrors.js';
import { intakeDraft } from './intakeDraft.svelte.js';
import { readAgainWithSignal } from './signalState.svelte.js';

export type ClientDraft = BffClientDraft;

const LIST = 'GET /api/practices/{practiceId}/client-drafts' as const;
const SAVE = 'PUT /api/practices/{practiceId}/client-drafts/{draftId}' as const;
const DISCARD = 'DELETE /api/practices/{practiceId}/client-drafts/{draftId}' as const;

/**
The query that names a draft on the form's address: its id, never a Client's.
*/
export const DRAFT_QUERY = 'draft';

/**
How long after the last key the form is saved.
*/
export const SAVE_AFTER_MS = 1000;

export async function loadClientDrafts(fetcher: Fetcher, practiceId: string): Promise<ClientDraft[]> {
	const response = await fetcher(routePath(LIST, { practiceId }));
	if (!response.ok) throw await refusalError(response);
	const { items } = await readRoute(LIST, response);
	return items;
}

export async function discardClientDraft(fetcher: Fetcher, practiceId: string, draftId: string): Promise<void> {
	const response = await fetcher(...routeRequest(DISCARD, { practiceId, draftId }));
	if (!response.ok) throw await refusalError(response);
}

const work: { timer?: ReturnType<typeof setTimeout> | undefined; sending: Promise<void> } = { sending: Promise.resolve() };

function didStopTimer(): boolean {
	const wasWaiting = work.timer !== undefined;
	clearTimeout(work.timer);
	work.timer = undefined;
	return wasWaiting;
}

/**
Saves the open form a moment after the last key.
*/
export function saveDraftSoon(): void {
	didStopTimer();
	work.timer = setTimeout(() => saveDraftNow(), SAVE_AFTER_MS);
}

/**
Saves what the last keys left unsaved, for a form that is being left. `isClosing`
lets the request outlive the page.
*/
export function saveDraftIfWaiting(isClosing = false): void {
	if (didStopTimer()) saveDraftNow(isClosing);
}

function saveDraftNow(isClosing = false): void {
	work.timer = undefined;
	const { scope: practiceId, id: draftId, answers, requestId } = intakeDraft;
	if (draftId === undefined) return;
	const { givenName, familyName, preferredName } = answers;
	// A Consultation Request holds its own email and phone, so its draft copies neither.
	const { email, phone } = requestId ? { email: '', phone: '' } : answers;
	const typed = { givenName, familyName, preferredName, email, phone };
	const send = () =>
		Object.values(typed).every((value) => value.trim() === '')
			? apiFetch(...routeRequest(DISCARD, { practiceId, draftId }, { keepalive: isClosing }))
			: apiFetch(
					...routeRequest(SAVE, { practiceId, draftId }, {
						keepalive: isClosing,
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ ...typed, consultationRequestId: requestId })
					})
				);
	work.sending = save(isClosing ? undefined : work.sending, send, answers);
}

/*
 * One save at a time, so the last to land is the last typed. One that fails
 * says nothing: what was typed is still on the device, and goes with the next
 * key or once the signal is back.
 */
async function save(before: Promise<void> | undefined, send: () => Promise<Response>, answers: unknown): Promise<void> {
	// A page that is closing runs nothing after this turn, so its save starts in it.
	if (before) await before;
	try {
		const response = await send();
		if (response.ok && intakeDraft.answers === answers) intakeDraft.markSaved();
	} catch {
		readAgainWithSignal(work, saveDraftSoon);
	}
}

/**
Nothing more is saved, and what was being saved has landed: for the save of the
Client itself, which deletes the draft, so none comes back after it.
*/
export async function stopSavingDraft(): Promise<void> {
	didStopTimer();
	await work.sending;
}

/**
The form ended in a Client already on file, so its draft goes. One that could not
be deleted stays on the Clients list, where it can be discarded.
*/
export async function dropDraft(practiceId: string): Promise<void> {
	const { id } = intakeDraft;
	await stopSavingDraft();
	if (id === undefined) return;
	try {
		await discardClientDraft(apiFetch, practiceId, id);
	} catch {
		// As above.
	}
}
