import type { EngagementSummary } from '#lib/engagementDetail.js';
import type { PageData } from './$types';

export interface Properties {
	data: Pick<PageData, 'session'> & EngagementSummary;
}
