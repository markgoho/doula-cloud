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
		| 'isFormOpen'
		| 'isOpenerRefocused'
		| 'draft'
		| 'conflicts'
		| 'useSaved'
		| 'load'
		| 'start'
		| 'openForm'
		| 'cancelForm'
		| 'changeAnswer'
		| 'toggleOption'
		| 'save'
	>;
	reference: { practiceId: string; engagementId: string };
	clientName: string;
	timeZone: string;
	kind: string;
	offersBirthPlan: boolean;
	offersBirthPlanToStart: boolean;
	isClientErased: boolean;
	erasedBecause: (consequence: string) => string | undefined;
	/**
	What the last save said.
	*/
	savedMessage: string;
	loadFailure: Snippet<[string, () => void]>;
}
