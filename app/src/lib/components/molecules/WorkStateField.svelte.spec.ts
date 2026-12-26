import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { question } from '#testing/question.js';
import WorkStateField from './WorkStateField.svelte';

const state = () => question('Which state do you work from?');

describe('WorkStateField', () => {
	// The question is personal and its purpose isn't obvious (#415).
	it('says why it asks, and offers every state with none chosen', async () => {
		await render(WorkStateField, { value: '' });

		await expect.element(state().group).toHaveAccessibleDescription(/We don't need your address/);
		expect(state().answers()).toHaveLength(51);
		expect(state().value()).toBe('');
	});

	it('takes the state found by typing', async () => {
		await render(WorkStateField, { value: '' });

		await state().choose('New Jersey');

		await expect.poll(() => state().value()).toBe('New Jersey');
	});

	it('shows the state it was given', async () => {
		await render(WorkStateField, { value: 'New York' });

		expect(state().value()).toBe('New York');
		await expect.element(page.getByRole('radio', { name: 'New York', exact: true })).toBeVisible();
	});
});
