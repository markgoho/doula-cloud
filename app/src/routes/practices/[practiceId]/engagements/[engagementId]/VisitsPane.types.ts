import type { Snippet } from 'svelte';
import type { EngagementHours } from '#lib/hours.js';
import type { VisitAssignee } from '#lib/staff.js';
import type { PageData } from './$types';
import type { VisitsSection } from './visitsSection.svelte.js';

export interface Properties {
	section: Pick<
		VisitsSection,
		| 'hasSettled'
		| 'isOutOfDate'
		| 'error'
		| 'upcoming'
		| 'before'
		| 'earlier'
		| 'waitingListItems'
		| 'lastVisit'
		| 'load'
		| 'change'
		| 'reassign'
		| 'saved'
		| 'listActs'
	>;
	session: PageData['session'];
	reference: { practiceId: string; engagementId: string };
	clientName: string;
	/**
	Who may be named on a Visit here; none for a reader who may not name a colleague.
	*/
	doulas: VisitAssignee[] | undefined;
	/**
	The Staff ids of the Doulas on this birth.
	*/
	onBirth: readonly string[];
	rosterError: string;
	isClientErased: boolean;
	isCareEnded: boolean;
	/**
	The Visits whose hours cannot be counted until someone says how long they lasted.
	*/
	missingLengths: EngagementHours['missing'];
	erasedBecause: (consequence: string) => string | undefined;
	loadFailure: Snippet<[string, () => void]>;
}
