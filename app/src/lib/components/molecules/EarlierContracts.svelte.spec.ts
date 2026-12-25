import { page } from 'vitest/browser';
import { fixToday } from '#testing/fixedToday.js';
import { render } from 'vitest-browser-svelte';
import { describe, expect, it, vi } from 'vitest';
import EarlierContracts from './EarlierContracts.svelte';
import { PREVIOUS_CONTRACT_PDF_NOTICE } from './ContractStatus.types.js';

const TIME_ZONE = 'America/New_York';

fixToday('2026-12-10');

describe('EarlierContracts', () => {
	it('says the day, who voided it, and the request that asked', async () => {
		await render(EarlierContracts, {
			timeZone: TIME_ZONE,
			earlier: [
				{
					id: 'c1',
					voidedAt: '2026-11-09T15:00:00Z', voidedByErasure: false,
					voidedBy: 'Dee Whitlock',
					requestedBy: 'Kimiko Ito',
					reason: 'Signed the wrong template'
				}
			]
		});

		await expect.element(page.getByRole('heading', { name: 'Earlier Contract' })).toBeVisible();
		await expect.element(page.getByText('Nov 9 by Dee Whitlock')).toBeVisible();
		await expect.element(page.getByText('Asked by Kimiko Ito: Signed the wrong template')).toBeVisible();
	});

	it('anchors each one by its id, and draws no reason where none was asked', async () => {
		const { container } = await render(EarlierContracts, {
			timeZone: TIME_ZONE,
			earlier: [
				{ id: 'c2', voidedAt: '2026-11-10T15:00:00Z', voidedByErasure: false },
				{ id: 'c1', voidedAt: '2026-11-09T15:00:00Z', voidedByErasure: false }
			]
		});

		await expect.element(page.getByRole('heading', { name: 'Earlier Contracts' })).toBeVisible();
		// Case 3 of the rule: an id is not in the accessible tree.
		expect(container.querySelector('#contract-c1')).not.toBeNull();
		expect(container.querySelector('#contract-c2')).not.toBeNull();
		expect(page.getByText('Reason').elements()).toHaveLength(0);
		await expect.element(page.getByText('Nov 10')).toBeVisible();
	});

	it('says the Client was erased where her erasure voided it, with no name (#2997)', async () => {
		await render(EarlierContracts, {
			timeZone: TIME_ZONE,
			earlier: [{ id: 'c3', voidedAt: '2026-11-09T15:00:00Z', voidedByErasure: true }]
		});

		await expect.element(page.getByText('Nov 9 because the Client was erased')).toBeVisible();
	});

	it('names the PDF as an earlier Contract’s and downloads it, where the reader may have it', async () => {
		const onDownloadPdf = vi.fn().mockResolvedValue(undefined);
		await render(EarlierContracts, {
			timeZone: TIME_ZONE,
			earlier: [{ id: 'c4', voidedAt: '2026-11-09T15:00:00Z', voidedByErasure: false }],
			onDownloadPdf
		});

		await expect.element(page.getByText(PREVIOUS_CONTRACT_PDF_NOTICE)).toBeVisible();
		await page.getByRole('button', { name: 'Download signed PDF' }).click();
		expect(onDownloadPdf).toHaveBeenCalledOnce();
	});

	it('says why a download failed, and says it plainly when no message came', async () => {
		const onDownloadPdf = vi.fn().mockRejectedValueOnce(new Error("The signed copy can't be found")).mockRejectedValueOnce('no');
		await render(EarlierContracts, {
			timeZone: TIME_ZONE,
			earlier: [{ id: 'c5', voidedAt: '2026-11-09T15:00:00Z', voidedByErasure: false }],
			onDownloadPdf
		});

		await page.getByRole('button', { name: 'Download signed PDF' }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent("The signed copy can't be found");
		await page.getByRole('button', { name: 'Download signed PDF' }).click();
		await expect.element(page.getByRole('alert')).toHaveTextContent("We couldn't download the signed Contract. Try again.");
	});

	it('offers no download without onDownloadPdf', async () => {
		await render(EarlierContracts, { timeZone: TIME_ZONE, earlier: [{ id: 'c6', voidedAt: '2026-11-09T15:00:00Z', voidedByErasure: false }] });

		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('draws nothing for no earlier Contract', async () => {
		await render(EarlierContracts, { timeZone: TIME_ZONE, earlier: [] });

		expect(page.getByRole('heading').elements()).toHaveLength(0);
	});
});
