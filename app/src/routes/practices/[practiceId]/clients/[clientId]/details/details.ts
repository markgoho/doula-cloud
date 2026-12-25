/**
 * What every page of a Client's details journey needs and none of them
 * owns (#1610, ADR-0017's amendment of 2026-10-02): where it starts,
 * where it goes back to, what the Client is called, and the journey the
 * shared question pages are handed.
 */

import { resolve } from '$app/paths';
import { page } from '#lib/appState.svelte.js';
import { clientDetails } from '#lib/clientDetailsFlow.svelte.js';
import {
	isPreferredNameAskedAlone,
	ENGAGEMENT_PARAMETER,
	FIELD_PARAMETER,
	isFieldUnanswered,
	STEP_PARAMETER,
	unansweredStepIds
} from '#lib/clientDetailsJourney.js';
import { formatClientSince } from '#lib/dates.js';
import { intakeFlow } from '#lib/intakeFlow.svelte.js';
import { DETAILS_STEPS, intakeStepList, knownAsFrom } from '#lib/intakeJourney.js';
import { fullName } from '#lib/personName.js';
import { practiceTimeZone } from '#lib/practiceZone.js';
import { isFromRecord, type QuestionJourney } from '../../questions/questionJourney.js';
import { detailsSave } from './detailsSave.svelte.js';

export function detailsBasePath(practiceId: string, clientId: string): string {
	return resolve('/practices/[practiceId]/clients/[clientId]/details', { practiceId, clientId });
}

/**
 * The link that opens the journey, on her record and on her
 * Engagement's page. The Engagement's page names itself, so the
 * journey's first Back and its save return there.
 */
export function detailsHref(practiceId: string, clientId: string, engagementId?: string): string {
	const base = detailsBasePath(practiceId, clientId);
	return engagementId ? `${base}?${ENGAGEMENT_PARAMETER}=${encodeURIComponent(engagementId)}` : base;
}

/**
 * A Change on her record (#2048): the journey's door, naming the one
 * question it opens, so the door can forget an earlier visit first.
 */
export function detailsChangeHref(
	{ practiceId, clientId, engagementId }: { practiceId: string; clientId: string; engagementId?: string },
	slug: string,
	field?: string
): string {
	const box = field ? `&${FIELD_PARAMETER}=${encodeURIComponent(field)}` : '';
	const from = engagementId ? `&${ENGAGEMENT_PARAMETER}=${encodeURIComponent(engagementId)}` : '';
	return `${detailsBasePath(practiceId, clientId)}?${STEP_PARAMETER}=${encodeURIComponent(slug)}${box}${from}`;
}

/** The screen that opened the journey, at the part of the Client's page
 * the question belongs to: open on a piece of care, or on none. Where the first question's
 * Back goes, and where a save lands. */
export function returnHref(practiceId: string, clientId: string, engagementId?: string, hash = 'details'): string {
	const record = engagementId
		? resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId })
		: resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId });
	return `${record}#${hash}`;
}

/** The pane of her record a page under `details/` belongs to: the
 * Practice's questions for a section page, her details for the rest. */
export function recordPane(pathname: string): string {
	return pathname.includes('/details/sections/') ? 'practice-questions' : 'details';
}

function currentIds(): { practiceId: string; clientId: string } {
	return { practiceId: page.params.practiceId ?? '', clientId: page.params.clientId ?? '' };
}

/**
 * What the Client is called on these pages: #463's rule with no pronoun
 * in it, read off the record on file, so a name being changed does not
 * rename her under the reader's cursor.
 */
export function knownAs(): string {
	return knownAsFrom(clientDetails.record);
}

/**
 * Her details journey, as the shared question pages see it: its own
 * draft, every step, and Back to the screen that opened it. The journey
 * saves once, at its check page, or at the one question a Change on her
 * record opened (#2048).
 */
export const detailsQuestions: QuestionJourney = {
	get label() {
		return `${knownAs()}'s details`;
	},
	get caption() {
		const record = clientDetails.record;
		if (!record) return;
		const since = ` · Client since ${formatClientSince(record.createdAt, practiceTimeZone())}`;
		return `${fullName(record)}${since}`;
	},
	draft: clientDetails.draft,
	get steps() {
		const steps = intakeStepList(intakeFlow.sections, DETAILS_STEPS);
		const record = clientDetails.record;
		if (!record || isFromRecord(page.url.searchParams)) return steps;
		const asked = unansweredStepIds(record);
		return steps.filter((step) => asked.includes(step.id));
	},
	isAsked(fieldId: string) {
		const record = clientDetails.record;
		return !record || isFromRecord(page.url.searchParams) || isFieldUnanswered(record, fieldId);
	},
	get isPreferredNameAskedAlone() {
		const record = clientDetails.record;
		return Boolean(record) && !isFromRecord(page.url.searchParams) && isPreferredNameAskedAlone(record!);
	},
	get sections() {
		return intakeFlow.sections;
	},
	get isReady() {
		return intakeFlow.read.isLoaded && clientDetails.read.isLoaded;
	},
	get basePath() {
		const { practiceId, clientId } = currentIds();
		return detailsBasePath(practiceId, clientId);
	},
	get exitHref() {
		const { practiceId, clientId } = currentIds();
		return returnHref(practiceId, clientId, clientDetails.engagementId, recordPane(page.url.pathname));
	},
	get knownAs() {
		return knownAs();
	},
	save(href: string) {
		return detailsSave.save(detailsQuestions, href);
	}
};
