import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

import { MEDICAID_OVERRIDE_REFUSED, MEDICAID_REFUSAL, type MedicaidBlock } from '#lib/invoice.js';

import MedicaidInvoiceBlock from './MedicaidInvoiceBlock.svelte';

const block: MedicaidBlock = {
	blocked: true,
	program: 'New York Medicaid',
	canOverride: true,
	notCovered: ['Childcare', 'Placenta encapsulation']
};

async function setup({ canOverride = true, onOverride = vi.fn().mockResolvedValue(undefined) } = {}) {
	await render(MedicaidInvoiceBlock, { block: { ...block, canOverride }, onOverride });
	return { onOverride };
}

describe('MedicaidInvoiceBlock', () => {
	it('tells an Owner or an Admin why, and offers the statement', async () => {
		await setup();

		await expect.element(page.getByText(MEDICAID_REFUSAL)).toBeVisible();
		await expect
			.element(page.getByText("Only an Owner or Admin can say this. It's recorded with your name and the service."))
			.toBeVisible();
		await expect.element(page.getByLabelText('Service')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Create Invoice for this service' })).toBeVisible();
	});

	it('tells a Doula who can, and offers nothing', async () => {
		await setup({ canOverride: false });

		await expect.element(page.getByText(MEDICAID_REFUSAL)).toBeVisible();
		await expect.element(page.getByText(MEDICAID_OVERRIDE_REFUSED)).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Create Invoice for this service' })).not.toBeInTheDocument();
	});

	it('sends a service chosen from the list', async () => {
		const { onOverride } = await setup();

		await page.getByLabelText('Service').selectOptions('Childcare');
		await page.getByRole('button', { name: 'Create Invoice for this service' }).click();

		expect(onOverride).toHaveBeenCalledWith('Childcare');
	});

	it('sends a service written in', async () => {
		const { onOverride } = await setup();

		await page.getByLabelText('Service').selectOptions('Another service, written in');
		await page.getByLabelText('Service this Invoice is for').fill('  Newborn photography class ');
		await page.getByRole('button', { name: 'Create Invoice for this service' }).click();

		expect(onOverride).toHaveBeenCalledWith('Newborn photography class');
	});

	it('asks for a service before sending anything', async () => {
		const { onOverride } = await setup();

		await page.getByRole('button', { name: 'Create Invoice for this service' }).click();

		await expect.element(page.getByText('Choose the service this Invoice is for').first()).toBeVisible();
		expect(onOverride).not.toHaveBeenCalled();
	});

	it('asks for the written service when the written option is chosen and left empty', async () => {
		await setup();

		await page.getByLabelText('Service').selectOptions('Another service, written in');
		await page.getByRole('button', { name: 'Create Invoice for this service' }).click();

		await expect.element(page.getByText('Write the service this Invoice is for').first()).toBeVisible();
	});

	it("shows the server's refusal", async () => {
		await setup({ onOverride: vi.fn().mockRejectedValue(new Error('Write the service in 200 characters or fewer')) });

		await page.getByLabelText('Service').selectOptions('Childcare');
		await page.getByRole('button', { name: 'Create Invoice for this service' }).click();

		await expect.element(page.getByText('Write the service in 200 characters or fewer').first()).toBeVisible();
	});

	it('falls back to plain words when the failure has none', async () => {
		await setup({ onOverride: vi.fn().mockRejectedValue('offline') });

		await page.getByLabelText('Service').selectOptions('Childcare');
		await page.getByRole('button', { name: 'Create Invoice for this service' }).click();

		await expect.element(page.getByText("We couldn't create the Invoice. Try again.").first()).toBeVisible();
	});
});
