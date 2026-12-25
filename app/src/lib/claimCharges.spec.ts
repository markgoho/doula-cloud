import { SERVICE_PROBLEM } from './formErrors.js';
import { defined } from '#testing/defined.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { describe, expect, it, vi } from 'vitest';
import {
	chargeCode,
	chargeUnit,
	claimChargesValue,
	loadClaimCharges,
	saveClaimCharges,
	type ClaimCharge
} from './claimCharges.js';
import type { Fetcher } from './fetcher.js';
import { jsonResponse } from './testResponse.js';

const visit: ClaimCharge = { procedureCode: 'T1032', modifiers: [], unit: 'visit', amountCents: 12_000 };
const birth: ClaimCharge = { procedureCode: 'T1033', modifiers: [], unit: 'birth' };
const card = { charges: [visit, birth], rules: [] };
const path = '/api/practices/practice-1/claim-charges';

describe('claim charges', () => {
	it('reads the charges from the Practice path', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(card));

		expect(await loadClaimCharges(fetcher, 'practice-1')).toEqual(card);
		expect(fetcher).toHaveBeenCalledWith(path);
	});

	it('puts every charge as JSON', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(card));

		expect(await saveClaimCharges(fetcher, 'practice-1', [visit, birth])).toEqual(card);

		const [sentTo, init] = defined(sentRequests(fetcher)[0]);
		expect(sentTo).toBe(path);
		expect(init?.method).toBe('PUT');
		expect(sentJson(init)).toEqual({ charges: [visit, birth] });
	});

	it.each([
		['loadClaimCharges', loadClaimCharges],
		['saveClaimCharges', (fetcher: Fetcher, practiceId: string) => saveClaimCharges(fetcher, practiceId, [visit])]
	])('%s throws the refusal on a non-2xx answer', async (_name, call) => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ message: 'internal error' }, 500));

		await expect(call(fetcher, 'practice-1')).rejects.toThrow(SERVICE_PROBLEM);
	});

	it('names a service by its code, modifiers and unit', () => {
		expect(chargeCode({ ...visit, modifiers: ['U7', 'HD'] })).toBe('T1032 U7 HD');
		expect(chargeUnit(visit)).toBe('per visit');
		expect(chargeUnit({ ...visit, unit: '15-minute' })).toBe('per 15 minutes');
	});

	it('says each charge, and Not set when there is none', () => {
		expect(claimChargesValue([visit, birth])).toBe('T1032 $120.00, T1033 none');
		expect(claimChargesValue([birth])).toBe('Not set');
	});
});
