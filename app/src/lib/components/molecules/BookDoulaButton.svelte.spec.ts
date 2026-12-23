import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import BookDoulaButton from './BookDoulaButton.svelte';

describe('BookDoulaButton', () => {
	it('names the Doula in full to a screen reader, and books in one press', async () => {
		const onBook = vi.fn(async () => {});
		await render(BookDoulaButton, { name: 'Lena Vasquez', isPrimary: true, onBook });

		const button = page.getByRole('button', { name: 'Book Lena Vasquez', exact: true });
		await expect.element(button).toHaveTextContent('Book Lena');
		await button.click();

		expect(onBook).toHaveBeenCalledOnce();
	});
});
