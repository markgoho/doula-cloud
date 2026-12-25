import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import DoulaPickCard from './DoulaPickCard.svelte';

const lena = { id: 'o1', name: 'Lena Vasquez', isPicked: false, isAvailable: true };
const imani = { id: 'o2', name: 'Imani Brooks', isPicked: false, isAvailable: true };

describe('DoulaPickCard', () => {
	it('names each Doula with a button, and sends the pick', async () => {
		const onPick = vi.fn(async () => {});
		await render(DoulaPickCard, { pick: { doulas: [lena, imani] }, onPick });
		await expect.element(page.getByRole('heading', { name: 'Pick your doula' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Pick Imani Brooks' })).toHaveTextContent('Pick Imani');
		await page.getByRole('button', { name: 'Pick Lena Vasquez' }).click();
		expect(onPick).toHaveBeenCalledWith('o1');
	});

	it('says who was picked, takes focus there, and keeps the others to pick', async () => {
		const onPick = vi.fn(async () => {});
		const { rerender } = await render(DoulaPickCard, { pick: { doulas: [lena, imani] }, onPick });
		await page.getByRole('button', { name: 'Pick Lena Vasquez' }).click();
		await rerender({ pick: { doulas: [{ ...lena, isPicked: true }, imani] }, onPick });
		await expect.element(page.getByRole('heading', { name: 'You picked Lena' })).toHaveFocus();
		await expect.element(page.getByText('Picked', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Pick Imani Brooks' })).toBeVisible();
		expect(page.getByRole('button', { name: 'Pick Lena Vasquez' }).elements()).toHaveLength(0);
	});

	it('says a picked Doula is not available, and no more', async () => {
		await render(DoulaPickCard, { pick: { doulas: [{ ...lena, isPicked: true, isAvailable: false }, imani] }, onPick: vi.fn() });
		await expect.element(page.getByText('Not available')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Pick your doula' })).toBeVisible();
	});

	it.each([
		['the refusal', new Error('This doula is not available.'), 'This doula is not available.'],
		['a fallback', 'boom', "We couldn't save your pick. Try again."]
	])('says %s when the pick is refused', async (_name, cause, words) => {
		await render(DoulaPickCard, { pick: { doulas: [lena] }, onPick: vi.fn().mockRejectedValue(cause) });
		await page.getByRole('button', { name: 'Pick Lena Vasquez' }).click();
		await expect.element(page.getByText(words)).toBeVisible();
	});
});
