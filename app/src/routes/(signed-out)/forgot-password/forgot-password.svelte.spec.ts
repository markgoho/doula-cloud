import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';

const postSignedOut = vi.hoisted(() => vi.fn());
vi.mock('#lib/signedOutPost.js', () => ({ postSignedOut }));

describe('Forgot your password?', () => {
	it('offers Help signing in before the link is sent and after (#4677)', async () => {
		postSignedOut.mockResolvedValue(jsonResponse(undefined, 204));
		await render(Page);
		const help = testPage.getByRole('link', { name: 'Help signing in (opens in new tab)' });

		await expect.element(help).toHaveAttribute('href', 'https://doula.cloud/help/signing-in');
		await testPage.getByLabelText('Email address').fill('priya@example.test');
		await testPage.getByRole('button', { name: 'Send reset link' }).click();

		await expect.element(testPage.getByText(/we've sent a link/)).toBeVisible();
		await expect.element(help).toBeVisible();
	});
});
