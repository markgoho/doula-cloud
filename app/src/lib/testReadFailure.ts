import { expect } from 'vitest';
import { page } from 'vitest/browser';
import { PAGE_OFFLINE_WORDS } from './readWords.js';

/**
 * A page whose read never arrived: it says it needs a connection, never the raw error, and offers
 * "Try again" and the way back to the Client's record at `recordHref`.
 */
export async function expectNeedsConnection(recordHref: string): Promise<void> {
	await expect.element(page.getByText(PAGE_OFFLINE_WORDS)).toBeVisible();
	await expect.element(page.getByText('Failed to fetch')).not.toBeInTheDocument();
	await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();
	await expect
		.element(page.getByRole('link', { name: "Back to the Client's record" }))
		.toHaveAttribute('href', recordHref);
}
