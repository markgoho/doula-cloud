/*
 * The door to a Client's details journey (#1610). Her Engagement's page and
 * her record's "Add her details" link here, and the reader goes to the
 * first question with no answer on file (#2754): the run asks each
 * unanswered question once and no answered one. A record with nothing
 * missing has no run, so a stale link goes to the record.
 *
 * Each Change on her record links here too, naming its question
 * (`?step=`), and it sends the reader to that one question, marked as
 * reached from the record (#2048): Back goes to the record, and the
 * question saves.
 *
 * ## Why the draft is cleared here
 *
 * The same reason intake's own door gives: this URL is where a visit
 * starts, never somewhere a reader passes through in the middle of one.
 * The draft is mirrored per tab, so without this a second visit would
 * open what the first left half-typed rather than what her record now
 * holds.
 */
import { redirect } from '@sveltejs/kit';
import { apiFetchWithSession } from '#lib/api.js';
import { clientDetails } from '#lib/clientDetailsFlow.svelte.js';
import {
	canAddDetails,
	engagementOrigin,
	FIELD_PARAMETER,
	fieldOrigin,
	stepOrigin,
	unansweredStepIds
} from '#lib/clientDetailsJourney.js';
import { RECORD_QUERY, sectionSlug } from '#lib/intakeJourney.js';
import { detailsBasePath, returnHref } from './details.js';
import type { PageLoad } from './$types';

const SECTION_ID = /^section-(\d+)$/;

function slugOf(stepId: string): string {
	const section = SECTION_ID.exec(stepId);
	return section ? sectionSlug(Number(section[1])) : stepId;
}

export const load: PageLoad = async ({ params, url }) => {
	const engagementId = engagementOrigin(url.searchParams);
	clientDetails.open(params.clientId, engagementId);
	const base = detailsBasePath(params.practiceId, params.clientId);
	const step = stepOrigin(url.searchParams);
	const field = fieldOrigin(url.searchParams);
	if (step) redirect(307, `${base}/${step}?${RECORD_QUERY}${field ? `&${FIELD_PARAMETER}=${field}` : ''}`);

	await clientDetails.load(apiFetchWithSession, params.practiceId, params.clientId);
	const record = clientDetails.record;
	if (record && canAddDetails(record)) {
		const [first] = unansweredStepIds(record);
		redirect(307, first ? `${base}/${slugOf(first)}` : returnHref(params.practiceId, params.clientId, engagementId));
	}
	redirect(307, `${base}/date-of-birth`);
};
