import { expect } from 'vitest';
import { page } from 'vitest/browser';

/**
 * A refusal the error summary holds: its link goes to `href`, it is announced as an alert, and focus is on the
 * summary rather than on the button pressed. The summary's container has no role of its own, so focus is read
 * off the DOM.
 */
export async function expectFocusedRefusal(text: string, href: string): Promise<void> {
	const refusal = page.getByRole('link', { name: text, exact: true });
	await expect.element(refusal).toHaveAttribute('href', href);
	await expect.element(page.getByRole('alert').filter({ hasText: text })).toBeVisible();
	await expect.poll(() => document.activeElement?.contains(refusal.element())).toBe(true);
}
