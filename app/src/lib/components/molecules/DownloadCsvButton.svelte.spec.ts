import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import DownloadCsvButton from './DownloadCsvButton.svelte';

async function setup({ isExporting = false }: { isExporting?: boolean } = {}) {
	const onDownload = vi.fn(async () => {});
	await render(DownloadCsvButton, { isExporting, description: 'A spreadsheet of the 3 Contracts this list shows.', onDownload });
	return { onDownload };
}

describe('DownloadCsvButton', () => {
	it('is read with how many rows the file will hold, and downloads when pressed', async () => {
		const { onDownload } = await setup();

		const button = page.getByRole('button', { name: 'Download CSV' });
		await expect.element(button).toHaveAccessibleDescription('A spreadsheet of the 3 Contracts this list shows.');
		await button.click();

		expect(onDownload).toHaveBeenCalledOnce();
	});

	it('takes no margin when flush', async () => {
		await render(DownloadCsvButton, { isExporting: false, description: 'x', onDownload: async () => {}, isFlush: true });

		const box = page.getByRole('button', { name: 'Download CSV' }).element().parentElement!;
		expect(getComputedStyle(box).marginBlockStart).toBe('0px');
	});
});
