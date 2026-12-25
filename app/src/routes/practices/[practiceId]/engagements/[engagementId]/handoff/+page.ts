import { streamRead, type StreamedRead } from '#lib/streamedRead.svelte.js';
import type { EngagementSummary } from '#lib/engagementDetail.js';
import type { PageLoad } from './$types';

/**
 * Handed over unawaited, so a press on Handoff changes the screen at once
 * (#4762). A Doula who isn't attached is refused here as on the record
 * (ADR-0008), and the page draws nothing of the Client's until this answers,
 * unless the record drew it first.
 */
export const load: PageLoad = ({ params, fetch }): { read: Promise<StreamedRead<EngagementSummary>> } => ({
	read: streamRead(
		'GET /api/practices/{practiceId}/engagements/{engagementId}',
		{ practiceId: params.practiceId, engagementId: params.engagementId },
		{ fetcher: fetch }
	)
});
