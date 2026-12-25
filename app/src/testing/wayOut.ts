import { page } from 'vitest/browser';
import { expect } from 'vitest';

/**
The way out an error page offers a signed-out reader.
*/
export async function expectSignInLink(href: string): Promise<void> {
	const link = page.getByRole('link', { name: 'Sign in' });
	await expect.element(link).toBeVisible();
	expect(link.element()).toHaveAttribute('href', href);
}
