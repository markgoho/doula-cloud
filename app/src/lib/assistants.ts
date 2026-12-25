/**
 * AI assistants a Practice connected, and what they suggest (ADR-0086).
 */

const ASSISTANT_NAMES: Record<string, string> = { claude: 'Claude', chatgpt: 'ChatGPT' };

const TARGET_LABELS: Record<string, string> = {
	contract_terms: 'Contract terms',
	care_plan: 'Care Plan questions',
	birth_plan: 'Birth Plan questions'
};

/**
An assistant by the name its maker gives it, or the stored id for one this build has not met.
*/
export function assistantName(assistant: string): string {
	return ASSISTANT_NAMES[assistant] ?? assistant;
}

/**
The wording a suggestion is for.
*/
export function suggestionTargetLabel(target: string): string {
	return TARGET_LABELS[target] ?? target;
}
