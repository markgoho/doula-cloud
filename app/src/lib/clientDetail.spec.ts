import { describe, expect, it, vi } from 'vitest';
import {
	loadClientDetail,
	loadClientRecord,
	recordOf,
	resolvedFieldGroups,
	resolvedFieldValueText,
	survivorOf
} from './clientDetail.js';
import { jsonResponse as response } from './testResponse.js';

describe('loadClientDetail', () => {
	it('fetches the client detail path and returns the decoded record', async () => {
		const detail = { id: 'client-1', givenName: 'Ada', resolvedFields: [], engagements: [] };
		const fetcher = vi.fn().mockResolvedValue(response(detail));

		const result = await loadClientDetail(fetcher, 'practice-1', 'client-1');

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/client-1');
		expect(result).toEqual(detail);
	});

	it('throws with the response body text on a non-ok response', async () => {
		const fetcher = vi.fn().mockResolvedValue(response("This Client can't be found", 404));

		await expect(loadClientDetail(fetcher, 'practice-1', 'client-1')).rejects.toThrow("This Client can't be found");
	});
});

describe('a merged record', () => {
	const merged = { id: 'client-1', standing: 'merged', mergedInto: 'client-2' } as const;

	it('names its survivor and has no record to draw', () => {
		expect(survivorOf(merged)).toBe('client-2');
		expect(recordOf(merged)).toBeUndefined();
	});

	it('is a read that finds no record, and names the survivor, where a screen has nothing for a merged one', async () => {
		const fetcher = vi.fn().mockResolvedValue(response(merged));

		await expect(loadClientRecord(fetcher, 'practice-1', 'client-1')).rejects.toMatchObject({ status: 404, survivorId: 'client-2' });
	});

	it('gives the record of a live Client', async () => {
		const live = { id: 'client-1', standing: 'live', givenName: 'Ada', resolvedFields: [], engagements: [] };
		const fetcher = vi.fn().mockResolvedValue(response(live));

		await expect(loadClientRecord(fetcher, 'practice-1', 'client-1')).resolves.toEqual(live);
		expect(survivorOf(live as never)).toBeUndefined();
	});
});

describe('resolvedFieldValueText', () => {
	it('renders an unset value as an empty string', () => {
		expect(resolvedFieldValueText({ fieldId: 'f1', label: 'Notes', type: 'short_text', value: undefined })).toBe('');
	});

	it('renders checkbox true/false as Yes/No', () => {
		expect(resolvedFieldValueText({ fieldId: 'f1', label: 'Consented', type: 'checkbox', value: true })).toBe('Yes');
		expect(resolvedFieldValueText({ fieldId: 'f1', label: 'Consented', type: 'checkbox', value: false })).toBe('No');
	});

	it('joins a multi_select array', () => {
		expect(
			resolvedFieldValueText({ fieldId: 'f1', label: 'Diets', type: 'multi_select', value: ['Vegan', 'Gluten-free'] })
		).toBe('Vegan, Gluten-free');
	});

	it('renders a stored number as text', () => {
		expect(resolvedFieldValueText({ fieldId: 'f1', label: 'Children', type: 'short_text', value: 3 })).toBe('3');
	});

	it('renders a non-array multi_select value as plain text, defensively', () => {
		expect(resolvedFieldValueText({ fieldId: 'f1', label: 'Diets', type: 'multi_select', value: 'Vegan' })).toBe(
			'Vegan'
		);
	});

	it('renders a short_text value as plain text', () => {
		expect(resolvedFieldValueText({ fieldId: 'f1', label: 'Notes', type: 'short_text', value: 'Prefers texts' })).toBe(
			'Prefers texts'
		);
	});
});

function header(label: string) {
	return { fieldId: label, label, type: 'section_header' as const, value: undefined };
}

function text(label: string) {
	return { fieldId: label, label, type: 'short_text' as const, value: undefined };
}

describe('resolvedFieldGroups', () => {
	it('groups the fields between two headers under the first, with the fields before any header untitled', () => {
		expect(
			resolvedFieldGroups([text('Pets'), header('Health'), text('Allergies'), text('Medications'), header('Birth'), text('Place')])
		).toEqual([
			{ fields: [text('Pets')] },
			{ heading: 'Health', fields: [text('Allergies'), text('Medications')] },
			{ heading: 'Birth', fields: [text('Place')] }
		]);
	});

	it('drops a header with no field under it', () => {
		expect(resolvedFieldGroups([header('Empty'), header('Health'), text('Allergies'), header('Trailing')])).toEqual([
			{ heading: 'Health', fields: [text('Allergies')] }
		]);
	});
});
