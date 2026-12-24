import { streamRead, type StreamedRead } from '#lib/streamedRead.svelte.js';
import type { CantdoState } from '#lib/cantDo.js';
import type { EngagementSummary } from '#lib/engagementDetail.js';
import type { PageLoad } from './$types';

/**
 * The Engagement itself, read through `load` (#695) so a hovered link
 * starts it, and handed over unawaited (#2249), so a click changes screen
 * at once.
 *
 * Only this one section and "I can't do this one" are read here: the second
 * is drawn above every section, so it lands with the first or moves the page
 * (#4484). The other six -- Visits, Messages, both Plan types, the Contract,
 * the Invoices, the Offers -- stay after mount on purpose: they arrive one at
 * a time and each renders as it lands.
 *
 * A Doula who is not attached to this Engagement gets a 403 (ADR-0008,
 * #350), which the screen draws as the page `practices/+error.svelte`
 * would.
 */
type RecordRead = EngagementSummary & { cantDo?: CantdoState };

async function readRecord(
	reference: { practiceId: string; engagementId: string },
	fetcher: typeof globalThis.fetch
): Promise<StreamedRead<RecordRead>> {
	const [read, asked] = await Promise.all([
		streamRead('GET /api/practices/{practiceId}/engagements/{engagementId}', reference, { fetcher }),
		streamRead('GET /api/practices/{practiceId}/engagements/{engagementId}/cant-do', reference, { fetcher })
	]);
	if (!read.isLoaded) return read;
	return { isLoaded: true, value: { ...read.value, cantDo: asked.isLoaded ? asked.value : undefined } };
}

export const load: PageLoad = ({ params, fetch }): { read: Promise<StreamedRead<RecordRead>> } => ({
	read: readRecord({ practiceId: params.practiceId, engagementId: params.engagementId }, fetch)
});
