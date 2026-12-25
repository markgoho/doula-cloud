import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { componentOf } from '#testing/componentOf.js';
import PageReadPending from './PageReadPending.svelte';
import type { Properties } from './PageReadPending.types.js';

async function setup(read: Properties['read']) {
	await render(componentOf<Properties>(PageReadPending), { props: { title: 'Clients', read, skeleton: 'row' } });
}

describe('PageReadPending.svelte', () => {
	it('titles a failed read and says why it failed', async () => {
		await setup({ status: 'failed', message: "Your Clients didn't load." });

		await expect.element(page.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
		await expect.element(page.getByRole('alert')).toHaveTextContent("Your Clients didn't load.");
	});

	it('titles a loading read and names what is loading', async () => {
		await setup({ status: 'loading', label: 'Loading your Clients' });

		await expect.element(page.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
		await expect
			.element(page.getByRole('status', { name: 'Loading your Clients' }))
			.toHaveAttribute('aria-busy', 'true');
	});
});
