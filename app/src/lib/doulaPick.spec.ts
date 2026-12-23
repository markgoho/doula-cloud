import { describe, expect, it, vi } from 'vitest';
import { firstNameOf, pickDoula, pickHeading, type DoulaChoice } from './doulaPick.js';
import { jsonResponse } from './testResponse.js';

const lena: DoulaChoice = { id: 'o1', name: 'Lena Vasquez', isPicked: false, isAvailable: true };
const imani: DoulaChoice = { id: 'o2', name: 'Imani Brooks', isPicked: false, isAvailable: true };

describe('pickHeading', () => {
	it.each([
		['nobody picked', [lena, imani], 'Pick your doula'],
		['a pick', [{ ...lena, isPicked: true }, imani], 'You picked Lena'],
		['a pick no longer available, with somebody left', [{ ...lena, isPicked: true, isAvailable: false }, imani], 'Pick your doula'],
		['a pick no longer available, with nobody left', [{ ...lena, isPicked: true, isAvailable: false }], 'You picked Lena']
	])('says %s', (_name, doulas, heading) => {
		expect(pickHeading({ doulas })).toBe(heading);
	});
});

describe('pickDoula', () => {
	it('sends the id the portal gave, and nothing else', async () => {
		const fetcher = vi.fn(async (_path: string, _init?: RequestInit) => jsonResponse({}));
		await pickDoula(fetcher, 'eng-1', 'o1');
		expect(fetcher).toHaveBeenCalledWith(
			'/api/portal/engagements/eng-1/doula-pick',
			expect.objectContaining({ method: 'PUT', body: JSON.stringify({ id: 'o1' }) })
		);
	});

	it('throws the refusal', async () => {
		const fetcher = vi.fn(async () => jsonResponse({ message: 'This doula is not available.', code: 'CONFLICT' }, 409));
		await expect(pickDoula(fetcher, 'eng-1', 'o1')).rejects.toThrow('This doula is not available.');
	});
});

it('names a doula by first name', () => {
	expect(firstNameOf(lena)).toBe('Lena');
});
