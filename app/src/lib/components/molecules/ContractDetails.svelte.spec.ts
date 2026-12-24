import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import ContractDetails from './ContractDetails.svelte';

describe('ContractDetails', () => {
	it('draws a detail as its name and leaves the words around it alone', async () => {
		const { container } = await render(ContractDetails, { text: 'The price is {{price}}, due [when].' });

		await expect.element(page.getByText('Price', { exact: true })).toHaveClass(/detail/);
		expect(container.textContent).toBe('The price is Price, due [when].');
	});

	it('shows no curly brace for a token it does not know', async () => {
		const { container } = await render(ContractDetails, { text: 'Hello {{nobody}}' });

		expect(container.textContent).toBe('Hello nobody');
	});
});
