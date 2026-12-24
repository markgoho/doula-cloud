import { describe, expect, it, vi } from 'vitest';
import { loadContractTemplate, sampleValues, saveContractTemplate } from './contractTemplate.js';
import { jsonResponse } from './testResponse.js';

describe('loadContractTemplate', () => {
	it('fetches the practice path and returns the decoded template', async () => {
		const template = { prose: 'Some prose' };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(template));

		const result = await loadContractTemplate(fetcher, 'practice-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/contract-template');
		expect(result).toEqual(template);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('not found', 404));

		await expect(loadContractTemplate(fetcher, 'practice-1')).rejects.toThrow('not found');
	});
});

describe('saveContractTemplate', () => {
	it('PUTs prose as JSON to the practice path', async () => {
		const saved = { prose: 'Updated prose' };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(saved));

		const result = await saveContractTemplate(fetcher, 'practice-1', 'Updated prose');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/contract-template', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ prose: 'Updated prose' })
		});
		expect(result).toEqual(saved);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse('only a Practice Owner can do that', 403));

		await expect(saveContractTemplate(fetcher, 'practice-1', 'prose')).rejects.toThrow(
			'only a Practice Owner can do that'
		);
	});
});

describe('sampleValues', () => {
	it('fills every detail, and the Practice with its own name', () => {
		expect(sampleValues('Riverside Doulas')).toEqual({
			practice_name: 'Riverside Doulas',
			client_name: 'Sarah Lee',
			price: '$2,400.00',
			engagement_start_date: '2027-03-02',
			engagement_end_date: '2027-06-14',
			scope_of_service: 'Three prenatal visits, the birth, and two postpartum visits'
		});
	});
});
