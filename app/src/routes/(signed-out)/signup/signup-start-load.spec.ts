import { describe, expect, it } from 'vitest';
import { loadEvent } from '#testing/loadEvent.js';
import { load } from './+page.js';

const identity = { email: 'priya@example.com', firstName: 'Priya', lastName: 'Sharma', workState: 'NY' };

function open(data: { identity: (typeof identity & { practiceCount: number }) | undefined }) {
	return load(loadEvent(load, { parent: async () => data }));
}

describe('/signup +page.ts load (#4864)', () => {
	it('starts a person who works at a Practice at the new one', async () => {
		await expect(open({ identity: { ...identity, practiceCount: 1 } })).rejects.toMatchObject({
			status: 307,
			location: '/signup/practice'
		});
	});

	it.each([
		['nobody', undefined],
		['a person with no Practice', { ...identity, practiceCount: 0 }]
	])('asks %s who they are', async (_who, who) => {
		await expect(open({ identity: who })).resolves.toBeUndefined();
	});
});
