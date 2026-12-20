import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { componentOf } from '#testing/componentOf.js';
import PageReadPending from './PageReadPending.svelte';
import type { Properties } from './PageReadPending.types.js';
import InPanel from '#testing/InPanel.svelte';

async function setup(read: Properties['read']) {
	await render(componentOf<Properties>(PageReadPending), { props: { title: 'Clients', read, skeleton: 'row' } });
}

describe('PageReadPending.svelte', () => {
	it('titles a failed read and says why it failed', async () => {
		await setup({ status: 'failed', message: 'Your Clients did not load.' });

		await expect.element(page.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
		await expect.element(page.getByRole('alert')).toHaveTextContent('Your Clients did not load.');
	});

	it('titles a loading read and names what is loading', async () => {
		await setup({ status: 'loading', label: 'Loading your Clients' });

		await expect.element(page.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
		await expect
			.element(page.getByRole('status', { name: 'Loading your Clients' }))
			.toHaveAttribute('aria-busy', 'true');
	});
});

describe('PageReadPending.svelte in a settings panel (#3617)', () => {
	it('titles a failed read as a level 2 heading', async () => {
		await render(InPanel, {
			props: {
				component: PageReadPending,
				props: { title: 'Rates', read: { status: 'failed', message: 'Rates did not load.' }, skeleton: 'row' }
			}
		});

		await expect.element(page.getByRole('heading', { level: 2, name: 'Rates' })).toBeVisible();
	});
});
