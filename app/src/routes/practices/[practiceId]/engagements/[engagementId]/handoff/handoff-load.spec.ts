import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse } from '#lib/testResponse.js';
import { loadedValue, settledRead } from '#lib/testStreamedRead.js';
import { engagementSummary } from '../engagementSummary.fixture.js';
import { load } from './+page.js';

const callLoad = () => load({ params: { practiceId: 'practice-1', engagementId: 'engagement-1' } } as Parameters<typeof load>[0]);

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('handoff/+page.ts load', () => {
	it('hands over the Engagement before it answers', async () => {
		const answer = Promise.withResolvers<Response>();
		const fetchMock = vi.fn(() => answer.promise);
		vi.stubGlobal('fetch', fetchMock);

		const loaded = await callLoad();
		answer.resolve(jsonResponse(engagementSummary));

		await expect(loadedValue(loaded)).resolves.toEqual(engagementSummary);
		expect(fetchMock).toHaveBeenCalledWith('/api/practices/practice-1/engagements/engagement-1', expect.anything());
	});

	it('hands over the refusal of a Doula who is not attached', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ code: 'ATTACHMENT_ENDED' }, 403)));

		await expect(settledRead(await callLoad())).resolves.toMatchObject({ isLoaded: false, response: { status: 403 } });
	});
});
