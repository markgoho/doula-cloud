/**
 * AI assistants a Practice connected, and what they suggest (ADR-0086).
 */
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import type {
	AssistantConnection,
	AssistantID,
	AssistantListResponse,
	FlagKey,
	SuggestionTarget,
	SuggestionWaiting
} from './bff.generated.js';
import { readRoute, routePath, routeRequest } from './bffRoute.js';

export type Connection = AssistantConnection;
export type Assistants = AssistantListResponse;
export type Suggestion = SuggestionWaiting;

const FLAG: FlagKey = 'assistants';

export const ASSISTANTS_NOT_ON = "AI assistants aren't on for your Practice yet.";
export const ASSISTANTS_NOT_YOURS = 'Only an Owner or Admin of a Practice can connect an AI assistant.';
export const ASSISTANTS_OFF = 'AI assistants are off for this Practice. An Owner can turn them on in Settings.';
export const ASSISTANT_LINK_INCOMPLETE =
	"This link to connect an assistant isn't complete. Start again from the assistant.";

/**
Whether assistants are on for a Practice (docs/flags.md). It decides what a
screen draws; the BFF is what refuses.
*/
export function hasAssistants(session: { flags?: readonly FlagKey[] }): boolean {
	return session.flags?.includes(FLAG) ?? false;
}

const KNOWN: Record<AssistantID, { name: string; maker: string; site: string }> = {
	claude: { name: 'Claude', maker: 'Anthropic', site: 'claude.ai' },
	chatgpt: { name: 'ChatGPT', maker: 'OpenAI', site: 'chatgpt.com' }
};

function isKnown(assistant: string): assistant is AssistantID {
	return Object.hasOwn(KNOWN, assistant);
}

const TARGET_LABELS: Record<SuggestionTarget, string> = {
	contract_terms: 'Contract terms',
	care_plan: 'Care Plan questions',
	birth_plan: 'Birth Plan questions'
};

/**
An assistant by the name its maker gives it, or the stored id for one this build has not met.
*/
export function assistantName(assistant: string): string {
	return isKnown(assistant) ? KNOWN[assistant].name : assistant;
}

/**
The wording a suggestion is for.
*/
export function suggestionTargetLabel(target: string): string {
	return isSuggestionTarget(target) ? TARGET_LABELS[target] : target;
}

export function isSuggestionTarget(target: string | undefined): target is SuggestionTarget {
	return target !== undefined && Object.hasOwn(TARGET_LABELS, target);
}

/**
What an assistant asks to connect with. The BFF sends the browser here with it,
and the approval sends it back unchanged.
*/
export interface AssistantRequest {
	assistant: AssistantID;
	challenge: string;
	state: string;
	name: string;
	/**
	The company that makes the assistant.
	*/
	maker: string;
	/**
	Where the browser goes once the person has answered.
	*/
	site: string;
}

/**
The request in an address, or `undefined` when it isn't a whole one.
*/
export function readAssistantRequest(query: Pick<URLSearchParams, 'get'>): AssistantRequest | undefined {
	const assistant = query.get('assistant');
	const challenge = query.get('challenge');
	if (!assistant || !challenge || !isKnown(assistant)) return undefined;
	return { assistant, challenge, state: query.get('state') ?? '', ...KNOWN[assistant] };
}

/**
Where the browser takes a no back to the assistant.
*/
export function declineAddress({ assistant, state }: AssistantRequest): string {
	return routePath('GET /api/assistant/decline', {}, new URLSearchParams({ assistant, state }));
}

const LIST = 'GET /api/practices/{practiceId}/assistants' as const;
const CONNECT = 'POST /api/practices/{practiceId}/assistants' as const;
const DISCONNECT = 'DELETE /api/practices/{practiceId}/assistants/{connectionId}' as const;
const ALLOW = 'PUT /api/practices/{practiceId}/assistants/allowed' as const;
const SUGGESTIONS = 'GET /api/practices/{practiceId}/suggestions' as const;
const DISCARD = 'DELETE /api/practices/{practiceId}/suggestions/{target}/{suggestionId}' as const;
const SAVE_TERMS = 'PUT /api/practices/{practiceId}/contract-template' as const;
const SAVE_QUESTIONS = 'PUT /api/practices/{practiceId}/plan-templates/{planType}' as const;

function withBody(body: unknown): RequestInit {
	return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

async function answered(fetcher: Fetcher, request: [path: string, init?: RequestInit]): Promise<Response> {
	const response = await fetcher(...request);
	if (!response.ok) throw new Error(await apiErrorMessage(response));
	return response;
}

export async function loadAssistants(fetcher: Fetcher, practiceId: string): Promise<Assistants> {
	return readRoute(LIST, await answered(fetcher, routeRequest(LIST, { practiceId })));
}

/**
Connects the assistant and gives the address the browser goes back to it at.
*/
export async function connectAssistant(
	fetcher: Fetcher,
	practiceId: string,
	{ assistant, challenge, state }: AssistantRequest
): Promise<string> {
	const request = routeRequest(CONNECT, { practiceId }, withBody({ assistant, challenge, state }));
	const { returnTo } = await readRoute(CONNECT, await answered(fetcher, request));
	return returnTo;
}

export async function disconnectAssistant(fetcher: Fetcher, practiceId: string, connectionId: string): Promise<void> {
	await answered(fetcher, routeRequest(DISCONNECT, { practiceId, connectionId }));
}

/**
Turns assistants on or off for the whole Practice. Off disconnects every one.
*/
export async function allowAssistants(fetcher: Fetcher, practiceId: string, isAllowed: boolean): Promise<void> {
	await answered(fetcher, routeRequest(ALLOW, { practiceId }, withBody({ allowed: isAllowed })));
}

export async function loadSuggestions(fetcher: Fetcher, practiceId: string): Promise<Suggestion[]> {
	const { items } = await readRoute(
		SUGGESTIONS,
		await answered(fetcher, routeRequest(SUGGESTIONS, { practiceId }))
	);
	return items;
}

export async function discardSuggestion(fetcher: Fetcher, practiceId: string, { id, target }: Suggestion): Promise<void> {
	await answered(fetcher, routeRequest(DISCARD, { practiceId, target, suggestionId: id }));
}

/**
Saves the suggested wording, by the same route a person's own change takes. The
id says where it came from, so Activity can.
*/
export async function saveSuggestion(
	fetcher: Fetcher,
	practiceId: string,
	{ id, target, terms, questions }: Suggestion
): Promise<void> {
	await answered(
		fetcher,
		target === 'contract_terms'
			? routeRequest(SAVE_TERMS, { practiceId }, withBody({ prose: terms, suggestionId: id }))
			: routeRequest(
					SAVE_QUESTIONS,
					{ practiceId, planType: target },
					withBody({ planType: target, fields: questions, suggestionId: id })
				)
	);
}

/**
What the Settings index says beside the setting.
*/
export function assistantsValue({ allowed, items }: Assistants, waiting: number): string {
	if (!allowed) return 'Off';
	const names = [...new Set(items.map((item) => item.name))].join(' and ');
	const connected = names === '' ? 'None connected' : names;
	if (waiting === 0) return connected;
	return `${connected}, ${waiting} ${waiting === 1 ? 'Suggestion' : 'Suggestions'} waiting`;
}
