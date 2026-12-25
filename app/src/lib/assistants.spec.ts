import { describe, expect, it, vi } from 'vitest';
import {
	allowAssistants,
	assistantName,
	assistantsValue,
	connectAssistant,
	declineAddress,
	discardSuggestion,
	disconnectAssistant,
	hasAssistants,
	isSuggestionTarget,
	loadAssistants,
	loadSuggestions,
	readAssistantRequest,
	saveSuggestion,
	suggestionTargetLabel,
	type Assistants,
	type Connection,
	type Suggestion
} from './assistants.js';
import { bodyText, jsonResponse } from './testResponse.js';

const connection: Connection = {
	id: 'connection-1',
	assistant: 'claude',
	name: 'Claude',
	connectedBy: 'Renata Alvarez',
	isYours: true,
	connectedAt: '2026-12-20T15:00:00Z'
};
const assistants: Assistants = { allowed: true, address: 'https://app.doula.cloud/api/assistant', items: [connection] };
const suggestion: Suggestion = {
	id: 'suggestion-1',
	target: 'care_plan',
	assistant: 'claude',
	suggestedBy: 'Renata Alvarez',
	suggestedAt: '2026-12-21T15:00:00Z',
	questions: [{ id: 'q1', type: 'short_text', label: 'Who else will be there?' }]
};

function answering(body: unknown, status = 200) {
	const fetcher = vi.fn((_path: string, _init?: RequestInit) => Promise.resolve(jsonResponse(body, status)));
	const sent = () => {
		const [path, init] = fetcher.mock.calls[0]!;
		const text = bodyText(init);
		return { path, method: init?.method ?? 'GET', body: text ? (JSON.parse(text) as unknown) : undefined };
	};
	return { fetcher, sent };
}

describe('what an assistant and its wording are called', () => {
	it('names the ones it knows, and gives back what it does not', () => {
		expect(assistantName('chatgpt')).toBe('ChatGPT');
		expect(assistantName('other')).toBe('other');
		expect(suggestionTargetLabel('contract_terms')).toBe('Contract terms');
		expect(suggestionTargetLabel('other')).toBe('other');
		expect(isSuggestionTarget('birth_plan')).toBe(true);
		expect(isSuggestionTarget('toString')).toBe(false);
		expect(isSuggestionTarget(undefined)).toBe(false);
	});

	it('is on only where the Flag is', () => {
		expect(hasAssistants({ flags: ['assistants'] })).toBe(true);
		expect(hasAssistants({ flags: ['medicaid-billing'] })).toBe(false);
		expect(hasAssistants({})).toBe(false);
	});
});

describe('what an assistant asks to connect with', () => {
	it('is read from the address, with its maker and where the browser goes after', () => {
		const request = readAssistantRequest(new URLSearchParams('assistant=claude&challenge=abc&state=x%26y'));

		expect(request).toEqual({ assistant: 'claude', challenge: 'abc', state: 'x&y', name: 'Claude', maker: 'Anthropic', site: 'claude.ai' });
		expect(declineAddress(request!)).toBe('/api/assistant/decline?assistant=claude&state=x%26y');
	});

	it.each(['', 'assistant=claude', 'challenge=abc', 'assistant=other&challenge=abc', 'assistant=toString&challenge=abc'])(
		'is nothing for "%s"',
		(query) => {
			expect(readAssistantRequest(new URLSearchParams(query))).toBeUndefined();
		}
	);

	it('needs no state', () => {
		expect(readAssistantRequest(new URLSearchParams('assistant=chatgpt&challenge=abc'))?.state).toBe('');
	});
});

describe('the assistants of a Practice', () => {
	it('reads them', async () => {
		const { fetcher, sent } = answering(assistants);

		expect(await loadAssistants(fetcher, 'p')).toEqual(assistants);
		expect(sent()).toEqual({ path: '/api/practices/p/assistants', method: 'GET', body: undefined });
	});

	it('connects one with only what it sent, and gives the address to go back to', async () => {
		const { fetcher, sent } = answering({ returnTo: 'https://claude.ai/back?code=1' });
		const request = readAssistantRequest(new URLSearchParams('assistant=claude&challenge=abc&state=x'))!;

		expect(await connectAssistant(fetcher, 'p', request)).toBe('https://claude.ai/back?code=1');
		expect(sent()).toEqual({
			path: '/api/practices/p/assistants',
			method: 'POST',
			body: { assistant: 'claude', challenge: 'abc', state: 'x' }
		});
	});

	it('disconnects one', async () => {
		const { fetcher, sent } = answering('', 204);

		await disconnectAssistant(fetcher, 'p', 'connection-1');

		expect(sent()).toMatchObject({ path: '/api/practices/p/assistants/connection-1', method: 'DELETE' });
	});

	it('turns them off for everyone', async () => {
		const { fetcher, sent } = answering('', 204);

		await allowAssistants(fetcher, 'p', false);

		expect(sent()).toEqual({ path: '/api/practices/p/assistants/allowed', method: 'PUT', body: { allowed: false } });
	});

	it('says what the BFF refused with', async () => {
		const { fetcher } = answering({ message: 'AI assistants are off for this Practice' }, 409);

		await expect(loadAssistants(fetcher, 'p')).rejects.toThrow('AI assistants are off for this Practice');
	});
});

describe('the Suggestions waiting', () => {
	it('reads them', async () => {
		const { fetcher } = answering({ items: [suggestion] });

		expect(await loadSuggestions(fetcher, 'p')).toEqual([suggestion]);
	});

	it('discards one', async () => {
		const { fetcher, sent } = answering('', 204);

		await discardSuggestion(fetcher, 'p', suggestion);

		expect(sent()).toMatchObject({ path: '/api/practices/p/suggestions/care_plan/suggestion-1', method: 'DELETE' });
	});

	it('saves the questions as a person would, naming the Suggestion', async () => {
		const { fetcher, sent } = answering({});

		await saveSuggestion(fetcher, 'p', suggestion);

		expect(sent()).toEqual({
			path: '/api/practices/p/plan-templates/care_plan',
			method: 'PUT',
			body: { planType: 'care_plan', fields: suggestion.questions, suggestionId: 'suggestion-1' }
		});
	});

	it('saves the Contract terms as an Owner would, naming the Suggestion', async () => {
		const { fetcher, sent } = answering({});

		await saveSuggestion(fetcher, 'p', { ...suggestion, target: 'contract_terms', terms: 'New terms.', questions: undefined });

		expect(sent()).toEqual({
			path: '/api/practices/p/contract-template',
			method: 'PUT',
			body: { prose: 'New terms.', suggestionId: 'suggestion-1' }
		});
	});
});

describe('assistantsValue', () => {
	it('says what is connected and what waits', () => {
		const chatgpt: Connection = { ...connection, id: 'connection-2', assistant: 'chatgpt', name: 'ChatGPT' };

		expect(assistantsValue({ ...assistants, allowed: false, items: [] }, 1)).toBe('Off');
		expect(assistantsValue({ ...assistants, items: [] }, 0)).toBe('None connected');
		expect(assistantsValue({ ...assistants, items: [connection, connection, chatgpt] }, 0)).toBe('Claude and ChatGPT');
		expect(assistantsValue(assistants, 1)).toBe('Claude, 1 Suggestion waiting');
		expect(assistantsValue(assistants, 2)).toBe('Claude, 2 Suggestions waiting');
	});
});
