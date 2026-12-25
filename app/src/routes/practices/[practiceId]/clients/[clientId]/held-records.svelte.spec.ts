import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page as testPage } from 'vitest/browser';
import type { ErasureHold } from '#lib/clientErasure.js';
import type { ErasedContact } from './clientSections.js';
import HeldRecords from './HeldRecords.svelte';
import { heldRecords, heldWords } from './page.fixture.js';

interface SetupOptions {
	hold?: ErasureHold;
	error?: string;
	contact?: ErasedContact;
}

async function setup({ hold = heldRecords, error = '', contact }: SetupOptions = {}) {
	const onFinish = vi.fn().mockResolvedValue(undefined);
	const onTold = vi.fn().mockResolvedValue(undefined);
	await render(HeldRecords, { hold, name: 'Ada', zone: 'America/New_York', error, contact, isTelling: false, onTold, onFinish });
	return { onFinish, onTold };
}

const told = { ...heldRecords, toldAt: '2026-12-02T16:00:00Z', toldBy: 'Renata Alvarez' };
const contact: ErasedContact = {
	name: 'Ada',
	email: 'ada@example.com',
	emailHref: 'mailto:ada@example.com?subject=x',
	phoneNumber: '(585) 555-0101',
	phoneHref: 'tel:+15855550101'
};

describe('Held records', () => {
	it('says what is kept and until when, with no button before then', async () => {
		await setup();

		await expect.element(testPage.getByRole('definition').filter({ hasText: 'Dec 10, 2032' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /Finish deleting/ })).not.toBeInTheDocument();
	});

	it.each([
		['mailing_unrecorded', 'Claim mailing not recorded'],
		['payer_undecided', 'Payer not finished with the Claim'],
		['no_period', 'No period set by the payer']
	] as const)('gives no date, and says why, when the reason is %s (#4610)', async (openReason, words) => {
		await setup({ hold: { held: true, awaitingPayment: true, openReason, canFinish: false } });

		await expect.element(testPage.getByRole('definition').filter({ hasText: 'No date yet' })).toHaveTextContent(words);
		await expect.element(testPage.getByText(/not paid/)).not.toBeInTheDocument();
	});

	it('finishes after the dialog once the period has ended', async () => {
		const { onFinish } = await setup({ hold: { held: true, until: '2032-12-10', awaitingPayment: false, canFinish: true } });

		await testPage.getByRole('button', { name: "Finish deleting Ada's records" }).click();
		await testPage.getByRole('button', { name: 'Finish deleting', exact: true }).click();

		expect(onFinish).toHaveBeenCalledOnce();
	});

	it('shows the words for the Client, and records that the Client was told', async () => {
		const { onTold } = await setup();

		await expect.element(testPage.getByText(heldWords)).toBeVisible();
		await testPage.getByRole('button', { name: 'Record that the Client was told' }).click();

		expect(onTold).toHaveBeenCalledOnce();
	});

	it('takes focus to the words right after the Erasure, with the ways to reach the Client', async () => {
		await setup({ contact });

		await expect.element(testPage.getByRole('heading', { name: 'Words for Ada' })).toHaveFocus();
		await expect.element(testPage.getByRole('link', { name: 'Email: ada@example.com' })).toHaveAttribute('href', contact.emailHref);
		await expect.element(testPage.getByRole('link', { name: 'Phone: (585) 555-0101' })).toHaveAttribute('href', contact.phoneHref);
	});

	it('draws no way to reach a Client who had none on the record', async () => {
		await setup({ contact: { name: 'Ada', email: '', phoneNumber: '' } });

		await expect.element(testPage.getByText(heldWords)).toBeVisible();
		await expect.element(testPage.getByText(/You will not see them again/)).not.toBeInTheDocument();
	});

	it('keeps the words and says who told the Client and when, once told', async () => {
		await setup({ hold: told, contact });

		await expect.element(testPage.getByText(heldWords)).toBeVisible();
		await expect.element(testPage.getByRole('definition').filter({ hasText: 'Dec 2, 2026' })).toHaveTextContent('Renata Alvarez');
		await expect.element(testPage.getByRole('button', { name: 'Record that the Client was told' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link')).not.toBeInTheDocument();
	});

	it('shows a refusal in words', async () => {
		await setup({ error: 'These records must be kept until December 10, 2032' });

		await expect.element(testPage.getByText('These records must be kept until December 10, 2032')).toBeVisible();
	});
});
