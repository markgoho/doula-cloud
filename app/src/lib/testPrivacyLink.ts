import { page } from 'vitest/browser';
import { expect } from 'vitest';
import { privacyPolicyUrl } from '#lib/legal.js';

export const PRIVACY_LINK_AFTER_MAIN = { href: privacyPolicyUrl, followsMain: true };

/**
What every Portal shell spec reads (#1558): the Privacy Policy link in the
page footer landmark, where it goes, and whether it comes after `<main>` in
the document, so it is in the same place on every Portal screen.
*/
export async function readPrivacyLink(): Promise<{ href: string | null; followsMain: boolean }> {
	const link = page
		.getByRole('contentinfo')
		.getByRole('link', { name: 'Privacy Policy (opens in new tab)' });
	await expect.element(link).toBeVisible();
	const main = page.getByRole('main').element();
	return {
		href: link.element().getAttribute('href'),
		followsMain: Boolean(main.compareDocumentPosition(link.element()) & Node.DOCUMENT_POSITION_FOLLOWING)
	};
}
