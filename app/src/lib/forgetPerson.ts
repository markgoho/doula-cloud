import { forgetAccountRead } from './accountRead.svelte.js';
import { cannotBeReachedDraft } from './cannotBeReachedDraft.svelte.js';
import { forgetWaiting } from './deviceReads.js';
import { forgetRoster } from './doulaRoster.js';
import { editMergeDraft } from './editMergeDraft.svelte.js';
import { forgetHeldReads } from './heldReads.svelte.js';
import { intakeDraft } from './intakeDraft.svelte.js';
import { forgetIntakeHandoff } from './intakeHandoff.js';
import { forgetColors } from './personHue.js';
import { forgetPictures } from './personPictures.svelte.js';
import { forgetSessionRead } from './practiceSession.js';
import { forgetRecordNames } from './recordNames.svelte.js';
import { forgetSignal } from './signalState.svelte.js';
import { forgetTypedForms } from './typedForms.js';
import { forgetUnsentWrites } from './unsentWrites.svelte.js';

/**
 * Forgets everything read for the signed-in person that this tab holds in
 * memory (#4478): the one list, for every way a session ends. A new store of
 * such reads is added here. What the device keeps is `deviceStore.ts`'s, whose
 * rule for unsent work differs by how the session ended (ADR-0059).
 */
export function forgetPerson(): void {
	forgetAccountRead();
	forgetSessionRead();
	forgetRecordNames();
	forgetPictures();
	forgetColors();
	forgetHeldReads();
	forgetWaiting();
	forgetSignal();
	forgetRoster();
	forgetIntakeHandoff();
	intakeDraft.forget();
	editMergeDraft.clear();
	cannotBeReachedDraft.forget();
	forgetTypedForms();
	forgetUnsentWrites();
}
