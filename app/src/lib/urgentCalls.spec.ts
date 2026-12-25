import { SERVICE_PROBLEM } from './formErrors.js';
import { defined } from '#testing/defined.js';
import { describe, expect, it, vi } from 'vitest';
import { loadUrgentCalls, saveUrgentCalls } from './urgentCalls.js';
import type { Fetcher } from './fetcher.js';
import { jsonResponse } from './testResponse.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';

const setting = { phone: '+15855550142', line: 'Labor, or bleeding' };

const refused: Fetcher = () => Promise.resolve(jsonResponse({ message: 'internal error' }, 500));

describe('urgent calls', () => {
	it('reads the number and the line', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(setting));

		expect(await loadUrgentCalls(fetcher, 'practice-1')).toEqual(setting);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/urgent-calls');
	});

	it('puts both together', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(setting));

		expect(await saveUrgentCalls(fetcher, 'practice-1', setting)).toEqual(setting);
		const [path, init] = defined(sentRequests(fetcher)[0]);
		expect(path).toBe('/api/practices/practice-1/urgent-calls');
		expect(init?.method).toBe('PUT');
		expect(sentJson(init)).toEqual(setting);
	});

	it('throws the refusal, reading or saving', async () => {

		await expect(loadUrgentCalls(refused, 'practice-1')).rejects.toThrow(SERVICE_PROBLEM);
		await expect(saveUrgentCalls(refused, 'practice-1', setting)).rejects.toThrow(SERVICE_PROBLEM);
	});
});
