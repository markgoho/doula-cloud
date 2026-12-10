import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import StatusCardList from './StatusCardList.svelte';

describe('StatusCardList', () => {
	it('is a list of the cards it is given', async () => {
		await render(StatusCardList, {
			children: createRawSnippet(() => ({ render: () => '<span style="display:contents"><li>One</li><li>Two</li></span>' }))
		});

		expect(page.getByRole('listitem').all()).toHaveLength(2);
		await expect.element(page.getByRole('list')).toBeVisible();
	});
});
