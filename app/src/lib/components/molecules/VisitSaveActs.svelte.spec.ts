import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import VisitSaveActs from './VisitSaveActs.svelte';

const acts = { label: 'Add a Visit', anywayLabel: 'Add anyway' };

describe('VisitSaveActs', () => {
	it('saves under its own name, and cancels', async () => {
		const onCancel = vi.fn();
		await render(VisitSaveActs, { ...acts, onCancel });

		await expect.element(page.getByRole('button', { name: 'Add a Visit' })).toHaveAttribute('type', 'submit');
		await page.getByRole('button', { name: 'Cancel' }).click();

		expect(onCancel).toHaveBeenCalledOnce();
	});

	it('moves focus to an overlap and names the save that allows it', async () => {
		await render(VisitSaveActs, { ...acts, overlapWarning: 'Overlaps another Visit: Bo Ng', onCancel: vi.fn() });

		await expect.element(page.getByText('Overlaps another Visit: Bo Ng')).toHaveFocus();
		await expect.element(page.getByRole('button', { name: 'Add anyway' })).toBeVisible();
		expect(page.getByRole('button', { name: 'Add a Visit' }).elements()).toHaveLength(0);
	});

	it('says what refused the save, and draws a further act', async () => {
		const children = createRawSnippet(() => ({ render: () => '<a href="#day">Clear the day</a>' }));
		await render(VisitSaveActs, { ...acts, forbidden: 'You cannot add this Visit.', onCancel: vi.fn(), children });

		await expect.element(page.getByRole('alert')).toHaveTextContent('You cannot add this Visit.');
		await expect.element(page.getByRole('link', { name: 'Clear the day' })).toBeVisible();
	});
});
