import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { describe, expect, it, vi } from 'vitest';
import '#lib/styles/app.css';
import type { AvailableDoula } from '#lib/availableDoulas.js';
import AvailableDoulaRows from './AvailableDoulaRows.svelte';

const doulas: AvailableDoula[] = [
	{ staffId: 'priya', name: 'Priya Raman', why: 'Free that day', isContractor: false },
	{ staffId: 'bethany', name: 'Bethany Kroll', why: 'On call for 1 other birth', isContractor: false },
	{ staffId: 'lena', name: 'Lena Vasquez', why: 'Contractor', isContractor: true }
];

async function setup(properties: { busyId?: string; isTinted?: boolean } = {}) {
	const onPut = vi.fn();
	const onOffer = vi.fn();
	await render(AvailableDoulaRows, { doulas, onPut, onOffer, ...properties });
	return { onPut, onOffer };
}

describe('AvailableDoulaRows', () => {
	it('names each Doula with the one fact that decides it', async () => {
		await setup();

		await expect.element(page.getByText('Priya Raman')).toBeVisible();
		await expect.element(page.getByText('Free that day')).toBeVisible();
		await expect.element(page.getByText('On call for 1 other birth')).toBeVisible();
	});

	it('puts an employee on call, and sends a contractor an Offer', async () => {
		const { onPut, onOffer } = await setup();

		await page.getByRole('button', { name: 'Put on call, Bethany Kroll' }).click();
		await page.getByRole('button', { name: 'Send an Offer, Lena Vasquez' }).click();

		expect(onPut).toHaveBeenCalledWith(doulas[1]);
		expect(onOffer).toHaveBeenCalledWith(doulas[2]);
		expect(page.getByRole('button', { name: 'Put on call, Lena Vasquez' }).elements()).toHaveLength(0);
	});

	it('makes only the first row primary', async () => {
		await setup();

		expect(page.getByRole('button', { name: 'Put on call, Priya Raman' }).element().className).toContain('primary');
		expect(page.getByRole('button', { name: 'Put on call, Bethany Kroll' }).element().className).not.toContain('primary');
	});

	it('holds the other rows while one is being put on call', async () => {
		await setup({ busyId: 'priya' });

		await expect.element(page.getByRole('button', { name: 'Put on call, Bethany Kroll' })).toBeDisabled();
	});

	it('tints each row with no edge when asked to', async () => {
		await setup({ isTinted: true });

		const row = getComputedStyle(page.getByRole('listitem').first().element());
		expect(row.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
		expect(row.borderTopWidth).toBe('0px');
	});

	it('wraps a long name inside its row at a phone width', async () => {
		await page.viewport(320, 700);
		await render(AvailableDoulaRows, {
			doulas: [{ staffId: 'long', name: 'Persephone Vandermeulen-Achterberg, CD(DONA)', why: 'Free that day', isContractor: false }],
			onPut: vi.fn(),
			onOffer: vi.fn(),
			isTinted: true
		});

		const row = page.getByRole('listitem').element().getBoundingClientRect();
		const button = page.getByRole('button', { name: /^Put on call/ }).element().getBoundingClientRect();
		expect(button.right).toBeLessThanOrEqual(row.right);
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
	});
});
