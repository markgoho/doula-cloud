import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import FieldRow from './FieldRow.svelte';

const FIELDS = createRawSnippet(() => ({
	render: () =>
		'<span style="display:contents"><label>Date received <input type="date"></label><label>Amount <input type="text"></label></span>'
}));

describe('FieldRow', () => {
	it('draws every field it is given, in source order', async () => {
		await render(FieldRow, { children: FIELDS });

		await expect.element(page.getByLabelText('Date received')).toBeVisible();
		await expect.element(page.getByLabelText('Amount')).toBeVisible();
		const inputs = [...document.querySelectorAll('input')];
		expect(inputs.map((input) => input.type)).toEqual(['date', 'text']);
	});
});
