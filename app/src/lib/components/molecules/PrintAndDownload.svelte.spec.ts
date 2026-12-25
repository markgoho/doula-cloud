import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inPrintMedia } from '#lib/testMedia.js';
import PrintAndDownload from './PrintAndDownload.svelte';

async function setup(properties: { isDownloading?: boolean; downloadError?: string } = {}) {
	const onDownload = vi.fn();
	await render(PrintAndDownload, {
		downloadLabel: 'Download Birth Plan (PDF)',
		isDownloading: false,
		downloadError: '',
		onDownload,
		...properties
	});
	return { onDownload };
}

const printButton = () => page.getByRole('button', { name: 'Print' });
const downloadButton = () => page.getByRole('button', { name: 'Download Birth Plan (PDF)' });

describe('PrintAndDownload', () => {
	afterEach(() => vi.restoreAllMocks());

	it('prints the page', async () => {
		const print = vi.spyOn(globalThis, 'print').mockImplementation(() => {});
		await setup();

		await printButton().click();

		expect(print).toHaveBeenCalledOnce();
	});

	it('asks for the file, and says nothing until a download fails', async () => {
		const { onDownload } = await setup();

		await downloadButton().click();

		expect(onDownload).toHaveBeenCalledOnce();
		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
	});

	it('holds the button while the file is on its way', async () => {
		const { onDownload } = await setup({ isDownloading: true });

		await expect.element(downloadButton()).toHaveAttribute('aria-disabled', 'true');
		expect(onDownload).not.toHaveBeenCalled();
	});

	it('says why a download failed, with the button still there', async () => {
		await setup({ downloadError: 'The file could not be made.' });

		await expect.element(page.getByRole('alert')).toHaveTextContent('The file could not be made.');
		await expect.element(downloadButton()).toBeVisible();
	});

	describe('on paper', () => {
		inPrintMedia();

		it('is not drawn', async () => {
			await setup();

			await expect.element(page.getByText('Print')).not.toBeVisible();
		});
	});
});
