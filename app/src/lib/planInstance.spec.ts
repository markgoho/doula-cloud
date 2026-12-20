import { describe, expect, it, vi } from 'vitest';
import {
	isAnswerChecked,
	answerOptions,
	answerText,
	acknowledgeClientBirthPlan,
	createInstance,
	loadClientBirthPlan,
	loadInstance,
	planProgress,
	saveAnswer,
	saveAnswers,
	answerWords,
	setAnswer,
	toggleMultiSelectOption,
	type Answers
} from './planInstance.js';
import { jsonResponse } from './testResponse.js';
import { sentRequests } from '#testing/sentRequests.js';

describe('loadInstance', () => {
	it('fetches the practice+engagement+planType path and returns the decoded instance', async () => {
		const instance = { engagementId: 'eng-1', planType: 'care_plan', fields: [], answers: {} };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(instance));

		const result = await loadInstance(fetcher, 'practice-1', 'eng-1', 'care_plan');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/plans/care_plan');
		expect(result).toEqual(instance);
	});

	it('returns undefined on a 404 (no instance created yet)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('not found', 404));

		const result = await loadInstance(fetcher, 'practice-1', 'eng-1', 'care_plan');

		expect(result).toBeUndefined();
	});

	it('throws with the response body text on any other non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('server error', 500));

		await expect(loadInstance(fetcher, 'practice-1', 'eng-1', 'care_plan')).rejects.toThrow('server error');
	});
});

describe('loadClientBirthPlan', () => {
	it('fetches the portal engagement birth-plan path and returns the decoded instance', async () => {
		const instance = { engagementId: 'eng-1', planType: 'birth_plan', fields: [], answers: {} };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(instance));

		const result = await loadClientBirthPlan(fetcher, 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/eng-1/birth-plan');
		expect(result).toEqual(instance);
	});

	it('returns null on a 404 (no birth plan created yet)', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('not found', 404));

		const result = await loadClientBirthPlan(fetcher, 'eng-1');

		expect(result).toBeNull();
	});

	it('throws with the response body text on any other non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('engagement not linked to this client', 403));

		await expect(loadClientBirthPlan(fetcher, 'eng-1')).rejects.toThrow('engagement not linked to this client');
	});
});

describe('acknowledgeClientBirthPlan', () => {
	it('POSTs to the portal engagement birth-plan/acknowledge path and returns the decoded instance', async () => {
		const instance = {
			engagementId: 'eng-1',
			planType: 'birth_plan',
			fields: [],
			answers: {},
			clientAcknowledgedAt: '2026-09-07T12:00:00Z'
		};
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(instance));

		const result = await acknowledgeClientBirthPlan(fetcher, 'eng-1');

		expect(fetcher).toHaveBeenCalledWith('/api/portal/engagements/eng-1/birth-plan/acknowledge', { method: 'POST' });
		expect(result).toEqual(instance);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('no birth plan found for this engagement', 404));

		await expect(acknowledgeClientBirthPlan(fetcher, 'eng-1')).rejects.toThrow('no birth plan found for this engagement');
	});
});

describe('createInstance', () => {
	it('POSTs to the practice+engagement+planType path and returns the decoded instance', async () => {
		const instance = { engagementId: 'eng-1', planType: 'birth_plan', fields: [], answers: {} };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(instance, 201));

		const result = await createInstance(fetcher, 'practice-1', 'eng-1', 'birth_plan');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/plans/birth_plan', {
			method: 'POST'
		});
		expect(result).toEqual(instance);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('no plan template found for this practice and plan type', 404));

		await expect(createInstance(fetcher, 'practice-1', 'eng-1', 'care_plan')).rejects.toThrow(
			'no plan template found for this practice and plan type'
		);
	});
});

describe('saveAnswers', () => {
	it('PUTs the full answers map as JSON to the practice+engagement+planType path', async () => {
		const answers: Answers = { f1: 'Jamie', f2: true };
		const instance = { engagementId: 'eng-1', planType: 'care_plan', fields: [], answers };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(instance));

		const result = await saveAnswers(fetcher, 'practice-1', 'eng-1', 'care_plan', answers);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/engagements/eng-1/plans/care_plan', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ answers })
		});
		expect(result).toEqual(instance);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('field f1 requires a string answer', 400));

		await expect(saveAnswers(fetcher, 'practice-1', 'eng-1', 'care_plan', {})).rejects.toThrow(
			'field f1 requires a string answer'
		);
	});
});

describe('setAnswer', () => {
	it('sets the answer for the given field id', () => {
		const result = setAnswer({}, 'f1', 'Jamie');
		expect(result).toEqual({ f1: 'Jamie' });
	});

	it('does not mutate the input object', () => {
		const original: Answers = { f1: 'Jamie' };
		setAnswer(original, 'f2', 'Alex');
		expect(original).toEqual({ f1: 'Jamie' });
	});

	it('clears the answer when set to an empty string', () => {
		const result = setAnswer({ f1: 'Jamie' }, 'f1', '');
		expect(result).toEqual({});
	});

	it('clears the answer when set to an empty array', () => {
		const result = setAnswer({ f1: ['A'] }, 'f1', []);
		expect(result).toEqual({});
	});

	it('leaves a false boolean answer in place (not treated as empty)', () => {
		const result = setAnswer({}, 'f1', false);
		expect(result).toEqual({ f1: false });
	});
});

describe('toggleMultiSelectOption', () => {
	it('adds the option when not yet selected', () => {
		const result = toggleMultiSelectOption({}, 'f1', 'Partner');
		expect(result).toEqual({ f1: ['Partner'] });
	});

	it('appends to existing selected options', () => {
		const result = toggleMultiSelectOption({ f1: ['Partner'] }, 'f1', 'Doula');
		expect(result).toEqual({ f1: ['Partner', 'Doula'] });
	});

	it('removes the option when already selected', () => {
		const result = toggleMultiSelectOption({ f1: ['Partner', 'Doula'] }, 'f1', 'Partner');
		expect(result).toEqual({ f1: ['Doula'] });
	});

	it('clears the field entirely when removing the last selected option', () => {
		const result = toggleMultiSelectOption({ f1: ['Partner'] }, 'f1', 'Partner');
		expect(result).toEqual({});
	});
});

describe('answerText', () => {
	it('returns the stored string value', () => {
		expect(answerText({ f1: 'Jamie' }, 'f1')).toBe('Jamie');
	});

	it("returns '' when unset or not a string", () => {
		expect(answerText({}, 'f1')).toBe('');
		expect(answerText({ f1: true }, 'f1')).toBe('');
	});
});

describe('isAnswerChecked', () => {
	it('returns true only when the stored value is exactly true', () => {
		expect(isAnswerChecked({ f1: true }, 'f1')).toBe(true);
		expect(isAnswerChecked({ f1: false }, 'f1')).toBe(false);
		expect(isAnswerChecked({}, 'f1')).toBe(false);
	});
});

describe('answerOptions', () => {
	it('returns the stored array value', () => {
		expect(answerOptions({ f1: ['Partner', 'Doula'] }, 'f1')).toEqual(['Partner', 'Doula']);
	});

	it('returns [] when unset or not an array', () => {
		expect(answerOptions({}, 'f1')).toEqual([]);
		expect(answerOptions({ f1: 'Partner' }, 'f1')).toEqual([]);
	});
});

describe('planProgress', () => {
	const header = { id: 'h1', type: 'section_header' as const, label: 'Labor', order: 0 };
	const question = (id: string) => ({ id, type: 'short_text' as const, label: id, order: 1 });

	it('counts the answered questions, never a section header', () => {
		expect(planProgress([header, question('a'), question('b'), question('c')], { a: 'Yes' })).toBe(
			'1 of 3 questions answered'
		);
	});

	it('says one question in the singular', () => {
		expect(planProgress([question('a')], {})).toBe('0 of 1 question answered');
	});

	it('says Complete once every question has an answer', () => {
		expect(planProgress([header, question('a')], { a: false })).toBe('Complete');
	});

	it('says so when the Plan asks nothing at all', () => {
		expect(planProgress([header], {})).toBe('This Plan asks no questions.');
	});
});

describe('saveAnswer', () => {
	it('PUTs one answer to its own path, an empty value as null', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ answers: {} }));

		await saveAnswer(fetcher, 'practice-1', 'eng-1', 'care_plan', 'f 1', 'Jamie');
		await saveAnswer(fetcher, 'practice-1', 'eng-1', 'care_plan', 'f1', []);

		expect(fetcher).toHaveBeenNthCalledWith(1, '/api/practices/practice-1/engagements/eng-1/plans/care_plan/answers/f%201', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ answer: 'Jamie' })
		});
		expect(sentRequests(fetcher)[1]?.[1]?.body).toBe('{"answer":null}');
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('field f1 requires a string answer', 400));

		await expect(saveAnswer(fetcher, 'practice-1', 'eng-1', 'care_plan', 'f1', 5)).rejects.toThrow(
			'field f1 requires a string answer'
		);
	});
});

describe('answerWords', () => {
	it('reads each type in words, and nothing for an unanswered or emptied question', () => {
		expect(answerWords({ id: 'a', type: 'short_text' }, { a: 'Hi' })).toBe('Hi');
		expect(answerWords({ id: 'a', type: 'short_text' }, { a: '' })).toBeUndefined();
		expect(answerWords({ id: 'a', type: 'short_text' }, {})).toBeUndefined();
		expect(answerWords({ id: 'a', type: 'checkbox' }, { a: true })).toBe('Yes');
		expect(answerWords({ id: 'a', type: 'checkbox' }, { a: false })).toBe('No');
		expect(answerWords({ id: 'a', type: 'multi_select' }, { a: ['x', 'y'] })).toBe('x, y');
		expect(answerWords({ id: 'a', type: 'multi_select' }, { a: [] })).toBeUndefined();
	});
});
