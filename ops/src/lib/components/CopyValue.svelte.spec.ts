import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import CopyValue from './CopyValue.svelte';

afterEach(() => vi.restoreAllMocks());

describe('CopyValue', () => {
	it('copies the value and says so', async () => {
		const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
		await render(CopyValue, { label: 'Key', value: 'abc' });

		await page.getByRole('button', { name: 'Copy Key' }).click();

		expect(writeText).toHaveBeenCalledWith('abc');
		await expect.element(page.getByRole('status')).toHaveTextContent('Copied');
	});

	it('says what to do when the browser refuses', async () => {
		vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
		await render(CopyValue, { label: 'Key', value: 'abc' });

		await page.getByRole('button', { name: 'Copy Key' }).click();

		await expect.element(page.getByText('Select it and copy it by hand')).toBeVisible();
		await expect.element(page.getByText('abc')).toBeVisible();
	});
});
