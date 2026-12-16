import { describe, expect, it } from 'vitest';
import { readGroups } from './groupedRead.js';
import type { StreamedRead } from './streamedRead.svelte.js';

const loaded = (value: string): Promise<StreamedRead<string>> => Promise.resolve({ isLoaded: true, value });

describe('readGroups', () => {
	it('hands the pages over by group, in the order the groups were named', async () => {
		const read = await readGroups(['a', 'b'] as const, [loaded('one'), loaded('two')], (pages) => ({ pages }));

		expect(read).toEqual({ isLoaded: true, value: { pages: { a: 'one', b: 'two' } } });
	});

	it('hands over the failed read as it is when any group fails', async () => {
		const failed: StreamedRead<string> = { isLoaded: false, response: new Response('no', { status: 403 }) } as StreamedRead<string>;

		const read = await readGroups(['a', 'b'] as const, [loaded('one'), Promise.resolve(failed)], (pages) => pages);

		expect(read).toBe(failed);
	});
});
