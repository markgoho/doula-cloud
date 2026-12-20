import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page as testPage } from 'vitest/browser';
import type { ErasureHold } from '#lib/clientErasure.js';
import HeldRecords from './HeldRecords.svelte';

interface SetupOptions {
	hold?: ErasureHold;
	error?: string;
}

async function setup({ hold = { held: true, until: '2032-12-10', awaitingPayment: false, canFinish: false }, error = '' }: SetupOptions = {}) {
	const onFinish = vi.fn().mockResolvedValue(undefined);
	await render(HeldRecords, { hold, name: 'Ada', error, onFinish });
	return { onFinish };
}

describe('Held records', () => {
	it('says what is kept and until when, with no button before then', async () => {
		await setup();

		await expect.element(testPage.getByText(/kept until Dec 10, 2032/)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /Finish deleting/ })).not.toBeInTheDocument();
	});

	it('says the time counts from payment while the claim is unpaid', async () => {
		await setup({ hold: { held: true, awaitingPayment: true, canFinish: false } });

		await expect.element(testPage.getByText(/counts from the day the claim is paid/)).toBeVisible();
	});

	it('finishes after the dialog once the period has ended', async () => {
		const { onFinish } = await setup({ hold: { held: true, until: '2032-12-10', awaitingPayment: false, canFinish: true } });

		await testPage.getByRole('button', { name: "Finish deleting Ada's records" }).click();
		await testPage.getByRole('button', { name: 'Finish deleting', exact: true }).click();

		expect(onFinish).toHaveBeenCalledOnce();
	});

	it('shows a refusal in words', async () => {
		await setup({ error: 'These records must be kept until December 10, 2032' });

		await expect.element(testPage.getByText('These records must be kept until December 10, 2032')).toBeVisible();
	});
});
