import type { Snippet } from 'svelte';
import type { OnCallSection } from './onCallSection.svelte.js';

export interface Properties {
	section: Pick<
		OnCallSection,
		| 'panel'
		| 'isUnread'
		| 'now'
		| 'today'
		| 'session'
		| 'reference'
		| 'clientName'
		| 'clientId'
		| 'dueDate'
		| 'description'
		| 'isSolo'
		| 'isAttachQuestion'
		| 'putDoulaOnWords'
		| 'isDoulaWanted'
		| 'canGiveDueDate'
		| 'load'
		| 'recordGap'
		| 'removeGap'
		| 'saveDays'
		| 'changed'
		| 'coverDone'
		| 'giveDueDate'
		| 'putDoulaOn'
	>;
	loadFailure: Snippet<[string, () => void]>;
}
