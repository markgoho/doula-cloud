import type { Snippet } from 'svelte';
import type { PlanSection } from './planSection.svelte.js';

export interface Properties {
	section: Pick<
		PlanSection,
		| 'isRead'
		| 'isUnread'
		| 'instance'
		| 'error'
		| 'isBusy'
		| 'draft'
		| 'conflicts'
		| 'useSaved'
		| 'load'
		| 'start'
		| 'openAnswer'
		| 'changeAnswer'
		| 'closeAnswer'
		| 'saveAnswer'
	>;
	clientName: string;
	timeZone: string;
	isClientErased: boolean;
	erasedBecause: (consequence: string) => string | undefined;
	loadFailure: Snippet<[string, () => void]>;
}
