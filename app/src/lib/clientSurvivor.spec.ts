import { beforeEach, describe, expect, it, vi } from 'vitest';
import { goto } from '$app/navigation';
import { loadClientRecordOrFollow } from './clientSurvivor.js';
import { jsonResponse as response } from './testResponse.js';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

const hrefFor = (survivorId: string) => `/survivor/${survivorId}`;

beforeEach(() => {
	vi.mocked(goto).mockReset();
});

describe('loadClientRecordOrFollow', () => {
	it.each(['merged', 'merged_then_erased'])('sends a %s record to its survivor, and still refuses it as a record', async (standing) => {
		const fetcher = vi.fn().mockResolvedValue(response({ id: 'client-1', standing, mergedInto: 'client-2' }));

		await expect(loadClientRecordOrFollow(fetcher, 'practice-1', 'client-1', hrefFor)).rejects.toMatchObject({ survivorId: 'client-2' });
		expect(goto).toHaveBeenCalledWith('/survivor/client-2', { replace: true });
	});

	it.each(['live', 'erased'])('gives a %s record as it is and goes nowhere', async (standing) => {
		const record = { id: 'client-1', standing, givenName: 'Ada', resolvedFields: [], engagements: [] };
		const fetcher = vi.fn().mockResolvedValue(response(record));

		await expect(loadClientRecordOrFollow(fetcher, 'practice-1', 'client-1', hrefFor)).resolves.toEqual(record);
		expect(goto).not.toHaveBeenCalled();
	});

	it('passes a refused read on without going anywhere', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ message: 'gone' }, 404));

		await expect(loadClientRecordOrFollow(fetcher, 'practice-1', 'client-1', hrefFor)).rejects.toMatchObject({ status: 404 });
		expect(goto).not.toHaveBeenCalled();
	});
});
