import { vi } from 'vitest';
import type { EngagementSummary } from '#lib/engagementDetail.js';
import { EngagementFacts } from '../routes/practices/[practiceId]/engagements/[engagementId]/engagementFacts.svelte.js';

/**
The Engagement facts a section module is given, with `changed` watched and the screen's status stood in.
*/
export function sectionFacts(current: EngagementSummary) {
	const facts = new EngagementFacts(
		() => current,
		() => Promise.resolve(current)
	);
	const changed = vi.spyOn(facts, 'changed');
	const acted = { say: vi.fn(), clear: vi.fn() };
	return { facts, changed, acted };
}
