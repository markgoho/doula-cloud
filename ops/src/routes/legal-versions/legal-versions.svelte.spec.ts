/* eslint-disable unicorn/no-null -- doula-ops answers null for a version not yet published */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Page from './+page.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: (route: string) => route }));

function dayFromToday(days: number): string {
	return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function version(
	document: string,
	documentName: string,
	days: number,
	publishedAt: string | null
): {
	document: string;
	documentName: string;
	version: string;
	change: string;
	material: boolean;
	publishedAt: string | null;
} {
	return {
		document,
		documentName,
		version: dayFromToday(days),
		change: `A change to the ${documentName}.`,
		material: true,
		publishedAt
	};
}

afterEach(() => vi.unstubAllGlobals());

describe('the Legal versions page', () => {
	it('offers Check and publish only for a version that takes effect later', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn<typeof fetch>(async () =>
				Response.json({
					items: [
						version('terms', 'Terms of Service', -30, null),
						version('terms', 'Terms of Service', 30, null),
						version('privacy', 'Privacy Policy', -1, '2026-12-17T18:00:00Z')
					]
				})
			)
		);
		await render(Page);

		await expect.element(page.getByRole('heading', { name: 'In effect' })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Takes effect later' })).toBeVisible();
		await expect.element(page.getByText('Published on December 17, 2026.')).toBeVisible();
		await expect.element(page.getByRole('link', { name: /^Check and publish/ })).toHaveLength(1);
		await expect.element(page.getByRole('link', { name: /^Check and publish the Terms of Service/ })).toBeVisible();
		await expect.element(page.getByText(/^Not published\./)).toHaveLength(1);
	});
});
