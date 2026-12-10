import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import EntrySection from './EntrySection.svelte';

async function setup() {
	const children = createRawSnippet(() => ({ render: () => '<p>The three years is for the refund.</p>' }));
	await render(EntrySection, { heading: 'Refunds', children });
}

describe('EntrySection (#284)', () => {
	it('puts its heading in an h2 and its text beside it', async () => {
		await setup();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Refunds' })).toBeVisible();
		await expect.element(testPage.getByText('The three years is for the refund.')).toBeVisible();
	});

	it('is one section', async () => {
		await setup();
		expect(document.querySelectorAll('section.entry')).toHaveLength(1);
	});
});
