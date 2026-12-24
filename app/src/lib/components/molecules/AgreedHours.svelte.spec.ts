import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { AddedHours } from '#lib/addedHours.js';
import AgreedHours from './AgreedHours.svelte';

const agreed = (id: string, minutes: number, amountCents?: number): AddedHours => ({
	id,
	state: 'agreed',
	minutes,
	amountCents,
	added: { at: '2026-12-20T15:00:00Z', by: 'Renata Alvarez' },
	agreed: { at: '2026-12-22T15:00:00Z', by: 'Camille Boyd' },
	terms: []
});

describe('AgreedHours', () => {
	it('says each set, its price and who signed it, and downloads the one pressed', async () => {
		const fetchPdf = vi.fn().mockResolvedValue(new Blob(['PDF']));
		await render(AgreedHours, { hours: [agreed('one', 600, 45_000), agreed('two', 60, 4500)], timeZone: 'UTC', fetchPdf });

		await expect.element(page.getByRole('listitem').first()).toHaveTextContent('Agreed Dec 22 10 more hours $450.00 Signed as Camille Boyd');
		await page.getByRole('button', { name: 'Download (PDF), 1 more hour' }).click();

		expect(fetchPdf).toHaveBeenCalledWith('two');
	});

	it('says why a download failed, on its own card', async () => {
		await render(AgreedHours, { hours: [agreed('one', 600, 45_000), agreed('two', 60, 4500)], timeZone: 'UTC', fetchPdf: () => Promise.reject(new Error('Not found')) });

		await page.getByRole('button', { name: /10 more hours/ }).click();

		await expect.element(page.getByRole('listitem').first().getByText('Not found')).toBeVisible();
		await expect.element(page.getByRole('alert')).toBeVisible();
	});

	it('gives a contractor neither the price nor the PDF', async () => {
		await render(AgreedHours, { hours: [agreed('one', 600)], timeZone: 'UTC' });

		await expect.element(page.getByText('10 more hours')).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
		expect(document.body.textContent).not.toContain('$');
	});
});
