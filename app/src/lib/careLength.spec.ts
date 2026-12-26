import { describe, expect, it, vi } from 'vitest';
import { defined } from '#testing/defined.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { careUntilWords, loadCareLength, saveCareLength, saveEngagementCareLength, typedWeeks } from './careLength.js';
import type { Fetcher } from './fetcher.js';
import { SERVICE_PROBLEM } from './formErrors.js';
import { jsonResponse } from './testResponse.js';

const usual = { birthWeeks: 6, postpartumWeeks: 12 };
const one = { practiceId: 'practice-1', engagementId: 'engagement-1' };
const refused: Fetcher = () => Promise.resolve(jsonResponse({ message: 'internal error' }, 500));

describe('typedWeeks', () => {
	it.each([[' 1 ', 1], ['52', 52], ['0', undefined], ['53', undefined], ['', undefined], ['6.5', undefined], ['-3', undefined]])('reads %j as %j', (typed, weeks) => {
		expect(typedWeeks(typed)).toBe(weeks);
	});
});

describe('careUntilWords', () => {
	it('says the weeks before the birth, and the day once it has happened', () => {
		expect(careUntilWords({ careWeeks: 1 }, 'UTC')).toBe('Care until 1 week after the birth');
		expect(careUntilWords({ careWeeks: 6, birthOutcome: 'live_birth', pregnancyEndedOn: '2020-01-01' }, 'UTC')).toBe('Care until Feb 12, 2020');
	});

	it('says nothing where nobody learned the day', () => {
		expect(careUntilWords({ careWeeks: 6, birthOutcome: 'unknown' }, 'UTC')).toBeUndefined();
	});
});

describe('the length of care', () => {
	it('reads and saves the usual length', async () => {
		const fetcher = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(usual)));

		expect(await loadCareLength(fetcher, 'practice-1')).toEqual(usual);
		expect(await saveCareLength(fetcher, 'practice-1', usual)).toEqual(usual);
		const [path, init] = defined(sentRequests(fetcher)[1]);
		expect(path).toBe('/api/practices/practice-1/care-length');
		expect(init?.method).toBe('PUT');
		expect(sentJson(init)).toEqual(usual);
	});

	it("saves one Engagement's own", async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ careWeeks: 30 }));

		await saveEngagementCareLength(fetcher, one, 30);

		const [path, init] = defined(sentRequests(fetcher)[0]);
		expect(path).toBe('/api/practices/practice-1/engagements/engagement-1/care-length');
		expect(sentJson(init)).toEqual({ careWeeks: 30 });
	});

	it('throws the refusal, reading or saving', async () => {
		await expect(loadCareLength(refused, 'practice-1')).rejects.toThrow(SERVICE_PROBLEM);
		await expect(saveCareLength(refused, 'practice-1', usual)).rejects.toThrow(SERVICE_PROBLEM);
		await expect(saveEngagementCareLength(refused, one, 30)).rejects.toThrow(SERVICE_PROBLEM);
	});
});
