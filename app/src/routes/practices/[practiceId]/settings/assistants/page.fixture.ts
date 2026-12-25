/*
 * The AI assistants screen (ADR-0086), as the continuum check sees it: two
 * connections, one never used, and a Suggestion waiting for each wording. The
 * Admin's tree is the Owner's less the switch, so it is swept where assistants
 * are off, which is where the Admin's words differ.
 */
import type { Assistants, Suggestion } from '#lib/assistants.js';
import { jsonResponse } from '#lib/testResponse.js';
import { practiceSession, type RouteFixture, type RouteVariant } from '../../../../routeFixture.js';
import { nth, TYPICAL_STAFF } from '../../../../typicalAgency.js';
import Page from './+page.svelte';

export const withAssistants = { flags: ['assistants' as const] };

export const connected: Assistants = {
	allowed: true,
	address: 'https://app.doula.cloud/api/assistant',
	items: [
		{
			id: 'connection-1',
			assistant: 'claude',
			name: 'Claude',
			connectedBy: 'Anne-Marie Ochieng-Whitfield',
			isYours: true,
			connectedAt: '2026-08-01T15:00:00Z',
			lastUsedAt: '2026-08-09T15:00:00Z'
		},
		{
			id: 'connection-2',
			assistant: 'chatgpt',
			name: 'ChatGPT',
			connectedBy: 'Margaretha Vandenberghe',
			isYours: false,
			connectedAt: '2026-08-02T15:00:00Z'
		}
	]
};

export const turnedOff: Assistants = { ...connected, allowed: false, items: [] };

const waiting = { assistant: 'claude', suggestedBy: 'Anne-Marie Ochieng-Whitfield', suggestedAt: '2026-08-09T15:00:00Z' };

export const termsSuggestion: Suggestion = {
	...waiting,
	id: 'suggestion-1',
	target: 'contract_terms',
	terms: 'Photographs\n\nWe never share a photograph of you or your baby without asking.\n\nSee https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake'
};

export const questionsSuggestion: Suggestion = {
	...waiting,
	id: 'suggestion-2',
	target: 'care_plan',
	questions: [
		{ id: 'q0', type: 'section_header', label: 'At home' },
		{ id: 'q1', type: 'single_select', label: 'Where will the baby sleep?', options: ['Bassinet', 'Crib', 'Not decided yet'] },
		{ id: 'q2', type: 'long_text', label: 'Who else will be there?' }
	]
};

export function answering(assistants: Assistants, suggestions: Suggestion[]) {
	return (path: string) => jsonResponse(path.endsWith('/suggestions') ? { items: suggestions } : assistants);
}

export const off: RouteVariant = {
	name: 'The AI assistants screen, turned off, as an Owner',
	respond: answering(turnedOff, [])
};

export const offAsAdmin: RouteVariant = {
	name: 'The AI assistants screen, turned off, as an Admin',
	pageData: practiceSession(['admin'], withAssistants),
	respond: answering(turnedOff, [])
};

export const notOn: RouteVariant = {
	name: 'The AI assistants screen, before they are on for the Practice',
	pageData: practiceSession(['owner'])
};

const typical: RouteVariant = {
	name: 'The AI assistants screen, with typical 14-doula agency data',
	typical: true,
	respond: answering(
		{ ...connected, items: connected.items.map((item, at) => ({ ...item, connectedBy: nth(TYPICAL_STAFF, at).name })) },
		[]
	)
};

export const fixture: RouteFixture = {
	name: 'The AI assistants screen, as an Owner',
	component: Page,
	params: { practiceId: 'practice-1' },
	url: 'https://example.test/practices/practice-1/settings/assistants',
	pageData: practiceSession(['owner'], withAssistants),
	respond: answering(connected, [termsSuggestion, questionsSuggestion]),
	readyText: 'AI assistants',
	variants: [typical, off, offAsAdmin, notOn]
};
