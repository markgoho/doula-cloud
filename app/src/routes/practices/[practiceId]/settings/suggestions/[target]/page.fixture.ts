/*
 * One Suggestion beside the wording in use (ADR-0086): terms, then questions,
 * then nothing waiting, and an Admin who may read suggested terms and not save
 * them.
 */
import type { Suggestion } from '#lib/assistants.js';
import { jsonResponse } from '#lib/testResponse.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../../routeFixture.js';
import { questionsSuggestion, termsSuggestion, withAssistants } from '../../assistants/page.fixture.js';
import Page from './+page.svelte';

export { questionsSuggestion, termsSuggestion } from '../../assistants/page.fixture.js';

const inUse: Record<string, unknown> = {
	'contract-template': { prose: 'Our terms\n\nWe come when labor starts.', isStarting: false },
	'plan-templates/care_plan': {
		planType: 'care_plan',
		fields: [{ id: 'q2', type: 'long_text', label: 'Who else will be there?', order: 0 }]
	}
};

export function answering(waiting: Suggestion[]) {
	return (path: string) => {
		const [, route = ''] = path.split('/api/practices/practice-1/', 2);
		return jsonResponse(inUse[route] ?? { items: waiting });
	};
}

const at = (target: string) => `https://example.test/practices/practice-1/settings/suggestions/${target}`;

export const questions: RouteVariant = {
	name: 'A Suggestion for the Care Plan questions, as an Admin',
	params: { practiceId: 'practice-1', target: 'care_plan' },
	url: at('care_plan'),
	pageData: practiceSession(['admin'], withAssistants),
	readyText: 'Suggested Care Plan questions'
};

export const termsAsAdmin: RouteVariant = {
	name: 'A Suggestion for the Contract terms, as an Admin',
	pageData: practiceSession(['admin'], withAssistants)
};

export const nothing: RouteVariant = {
	name: 'A Suggestion that is no longer waiting',
	respond: answering([])
};

export const asDoula: RouteVariant = {
	name: 'A Suggestion, as a Doula',
	pageData: practiceSession(['doula'], withAssistants)
};

export const fixture: RouteFixture = {
	name: 'A Suggestion for the Contract terms, as an Owner',
	component: Page,
	params: { practiceId: 'practice-1', target: 'contract_terms' },
	url: at('contract_terms'),
	pageData: practiceSession(['owner'], withAssistants),
	respond: answering([termsSuggestion, questionsSuggestion]),
	readyText: 'Suggested Contract terms',
	variants: [questions, termsAsAdmin, nothing, asDoula]
};
