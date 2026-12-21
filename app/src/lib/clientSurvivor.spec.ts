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
	it('sends a merged record to its survivor, and still refuses it as a record', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ id: 'client-1', standing: 'merged', mergedInto: 'client-2' }));

		await expect(loadClientRecordOrFollow(fetcher, 'practice-1', 'client-1', hrefFor)).rejects.toMatchObject({ survivorId: 'client-2' });
		expect(goto).toHaveBeenCalledWith('/survivor/client-2', { replace: true });
	});

	it('sends a merged record that was then erased to its survivor', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ id: 'client-1', standing: 'merged_then_erased', mergedInto: 'client-2' }));

		await expect(loadClientRecordOrFollow(fetcher, 'practice-1', 'client-1', hrefFor)).rejects.toMatchObject({ survivorId: 'client-2' });
		expect(goto).toHaveBeenCalledWith('/survivor/client-2', { replace: true });
	});

	it('gives a live record and goes nowhere', async () => {
		const live = { id: 'client-1', standing: 'live', givenName: 'Ada', resolvedFields: [], engagements: [] };
		const fetcher = vi.fn().mockResolvedValue(response(live));

		await expect(loadClientRecordOrFollow(fetcher, 'practice-1', 'client-1', hrefFor)).resolves.toEqual(live);
		expect(goto).not.toHaveBeenCalled();
	});

	it('gives an erased record as it is, which is not a survivor to follow', async () => {
		const erased = { id: 'client-1', standing: 'erased', givenName: 'Erased', resolvedFields: [], engagements: [] };
		const fetcher = vi.fn().mockResolvedValue(response(erased));

		await expect(loadClientRecordOrFollow(fetcher, 'practice-1', 'client-1', hrefFor)).resolves.toEqual(erased);
		expect(goto).not.toHaveBeenCalled();
	});

	it('passes a refused read on without going anywhere', async () => {
		const fetcher = vi.fn().mockResolvedValue(response({ message: 'gone' }, 404));

		await expect(loadClientRecordOrFollow(fetcher, 'practice-1', 'client-1', hrefFor)).rejects.toMatchObject({ status: 404 });
		expect(goto).not.toHaveBeenCalled();
	});
});
