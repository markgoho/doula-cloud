import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import AskedBy from './AskedBy.svelte';

const when = createRawSnippet(() => ({ render: () => '<span>11 days ago</span>' }));

describe('AskedBy', () => {
	it('says who asked, their roles and when', async () => {
		await render(AskedBy, { staffId: 'staff-1', name: 'Rowan Petrosyan', roles: ['doula'], when });

		await expect.element(page.getByText('Asked by')).toBeVisible();
		await expect.element(page.getByText('Rowan Petrosyan')).toBeVisible();
		await expect.element(page.getByText(', Doula')).toBeVisible();
		await expect.element(page.getByText('11 days ago')).toBeVisible();
	});

	it('says no role where it is given none', async () => {
		await render(AskedBy, { staffId: 'staff-1', name: 'Rowan Petrosyan', when });

		await expect.element(page.getByText('Doula')).not.toBeInTheDocument();
	});
});
