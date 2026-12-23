import type { EngagementSummary } from '#lib/engagementDetail.js';
import type { AnswerChange, Instance } from '#lib/planInstance.js';
import { jsonResponse } from '#lib/testResponse.js';
import { detail } from '../routes/practices/[practiceId]/engagements/[engagementId]/page.fixture.js';
import { PlanSection, type PlanType } from '../routes/practices/[practiceId]/engagements/[engagementId]/planSection.svelte.js';
import { apiFetchWithSession } from './apiMock.js';
import { sectionFacts } from './sectionFacts.js';
import { sentJson } from './sentRequests.js';

export function planOf(planType: PlanType, overrides: Partial<Instance> = {}): Instance {
	return {
		engagementId: 'engagement-1',
		planType,
		fields: [
			{ id: 'header', type: 'section_header', label: 'Labor', order: 0 },
			{ id: 'music', type: 'short_text', label: 'Music', order: 1 },
			{ id: 'lights', type: 'short_text', label: 'Lighting', order: 2 }
		],
		answers: { music: 'Quiet' },
		...overrides
	};
}

export interface PlanSetup {
	/**
	What the read answers; none is a plan not started.
	*/
	stored?: Instance;
	engagement?: Partial<EngagementSummary>;
	onRead?: () => Response | Promise<Response> | undefined;
	onPost?: () => Response | Promise<Response>;
	onPatch?: (changes: AnswerChange[]) => Response | Promise<Response>;
	onPutAnswer?: (fieldId: string, answer: Instance['answers'][string]) => Response | Promise<Response>;
}

/**
A plan's section as the screen creates it, over a mocked BFF. The spec mocks `#lib/api.js` with apiMock.
*/
export function planSetup(type: PlanType, { stored, engagement, onRead, onPost, onPatch, onPutAnswer }: PlanSetup = {}) {
	apiFetchWithSession.mockImplementation(async (path: string, init?: RequestInit) => {
		const answerId = /\/answers\/([^/]+)$/.exec(path)?.[1];
		if (onPutAnswer && answerId) {
			return onPutAnswer(decodeURIComponent(answerId), (sentJson(init) as { answer: Instance['answers'][string] }).answer);
		}
		if (onPost && init?.method === 'POST') return onPost();
		if (onPatch && init?.method === 'PATCH') return onPatch((sentJson(init) as { changes: AnswerChange[] }).changes);
		const overridden = await onRead?.();
		return overridden ?? (stored ? jsonResponse(stored) : jsonResponse('not found', 404));
	});
	const current: EngagementSummary = {
		...detail,
		kind: 'birth',
		offersBirthPlanToStart: true,
		hasCarePlan: stored !== undefined,
		hasBirthPlan: stored !== undefined,
		...engagement
	};
	const { facts, changed, acted } = sectionFacts(current);
	const section = new PlanSection(type, {
		facts,
		reference: () => ({ practiceId: 'practice-1', engagementId: 'engagement-1' }),
		acted
	});
	return { section, facts, changed, acted };
}
