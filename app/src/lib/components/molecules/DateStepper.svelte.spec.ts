import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import DateStepper from './DateStepper.svelte';

async function setup({ isEarlierDisabled = false }: { isEarlierDisabled?: boolean } = {}) {
	const onStep = vi.fn((event: MouseEvent) => event.preventDefault());
	await render(DateStepper, {
		label: 'Dates shown',
		dates: 'December 2026',
		earlier: { href: '#before', label: 'Earlier month', isDisabled: isEarlierDisabled },
		later: { href: '#after', label: 'Later month' },
		onStep
	});
	return { onStep };
}

describe('DateStepper', () => {
	it('says the dates it shows, in a group of its own', async () => {
		await setup();

		await expect.element(page.getByRole('group', { name: 'Dates shown' })).toBeVisible();
		await expect.element(page.getByRole('status')).toHaveTextContent('December 2026');
	});

	it('makes each arrow a link to where it leads, and says which way was pressed', async () => {
		const { onStep } = await setup();

		await expect.element(page.getByRole('link', { name: 'Earlier month' })).toHaveAttribute('href', '#before');
		await page.getByRole('link', { name: 'Later month' }).click();
		await page.getByRole('link', { name: 'Earlier month' }).click();

		expect(onStep.mock.calls.map((call) => (call as unknown[])[1])).toEqual(['later', 'earlier']);
	});

	it('keeps an arrow with nowhere to go in the tab order, aria-disabled', async () => {
		await setup({ isEarlierDisabled: true });

		await expect.element(page.getByRole('link', { name: 'Earlier month' })).toHaveAttribute('aria-disabled', 'true');
		await expect.element(page.getByRole('link', { name: 'Later month' })).not.toHaveAttribute('aria-disabled');
	});
});
