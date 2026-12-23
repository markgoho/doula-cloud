import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { afterEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { clearPageOverride, overridePage } from '#lib/appState.svelte.js';
import Layout from './+layout.svelte';

vi.mock('$app/state', () => import('#testing/routePage.js'));

const open = (claimId: string) =>
	overridePage({ params: { claimId }, url: new URL(`https://example.test/claims/${claimId}`), data: {} });

afterEach(clearPageOverride);

it('draws the Claim afresh when the address names another one (#4080)', async () => {
	const draw = vi.fn();
	open('first');
	await render(Layout, { children: createRawSnippet(() => ({ render: () => '<p>the Claim</p>', setup: () => void draw() })) });
	await expect.element(page.getByText('the Claim')).toBeVisible();

	open('second');

	await expect.poll(() => draw.mock.calls.length).toBe(2);
});
