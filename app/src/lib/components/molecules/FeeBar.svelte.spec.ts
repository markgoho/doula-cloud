import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import FeeBar from './FeeBar.svelte';

describe('FeeBar.svelte', () => {
	it('says what is paid of the price, and every part in words beside the bar', async () => {
		await render(FeeBar, {
			priceCents: 180_000,
			parts: [
				{ kind: 'paid', label: 'Paid', cents: 60_000, words: 'Paid $600' },
				{ kind: 'left', label: 'Left to bill', cents: 120_000, words: 'Left to bill $1,200' }
			]
		});

		await expect.element(page.getByText('$600 paid of $1,800')).toBeVisible();
		expect(page.getByRole('listitem').elements().map((item) => item.textContent)).toEqual(['Paid $600', 'Left to bill $1,200']);
		const [paid, left] = [...document.querySelectorAll('.bar span')].map((part) => part.getBoundingClientRect().width);
		expect(left! / paid!).toBeCloseTo(2, 1);
	});

	it('says $0 where nothing is paid', async () => {
		await render(FeeBar, { priceCents: 180_000, parts: [] });

		await expect.element(page.getByText('$0 paid of $1,800')).toBeVisible();
	});
});
