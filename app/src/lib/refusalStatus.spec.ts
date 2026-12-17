import { describe, expect, it } from 'vitest';
import { isRefusedRead } from './heldReads.svelte.js';
import { readWithStatus } from './refusalStatus.js';

const answering = (status: number) => async () => new Response('{}', { status });

async function failureOf(read: Promise<unknown>): Promise<unknown> {
	try {
		await read;
	} catch (error) {
		return error;
	}
	return 'did not fail';
}

describe('readWithStatus', () => {
	it('returns what the read returns', async () => {
		const response = await readWithStatus(answering(200), (fetcher) => fetcher('/x'));
		expect(response.status).toBe(200);
	});

	it('puts the status of a failed answer on the error the read throws', async () => {
		const error = await failureOf(
			readWithStatus(answering(404), async (fetcher) => {
				const response = await fetcher('/x');
				throw new Error(`gone ${response.status}`);
			})
		);
		expect(isRefusedRead(error)).toBe(true);
	});

	it('leaves a service problem a plain failure', async () => {
		const error = await failureOf(
			readWithStatus(answering(500), async (fetcher) => {
				await fetcher('/x');
				throw new Error('trouble');
			})
		);
		expect(isRefusedRead(error)).toBe(false);
	});

	it('leaves an error with no answer behind it as it is', async () => {
		const error = await failureOf(
			readWithStatus(answering(200), async () => {
				throw new Error('offline');
			})
		);
		expect(isRefusedRead(error)).toBe(false);
	});

	it('passes a thrown value that is not an Error through', async () => {
		const error = await failureOf(
			readWithStatus(answering(404), async (fetcher) => {
				await fetcher('/x');
				throw 'plain';
			})
		);
		expect(error).toBe('plain');
	});
});
