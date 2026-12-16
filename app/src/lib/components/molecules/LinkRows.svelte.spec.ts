import { render } from 'vitest-browser-svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '#lib/styles/app.css';
import LinkRows, { type LinkRow } from './LinkRows.svelte';

const rows: LinkRow[] = [
	{ label: 'Timezone', value: 'Eastern time (New York)', href: '/timezone' },
	{ label: 'Preferred pharmacy', value: 'No longer asked' }
];

describe('LinkRows', () => {
	it('makes a row with a place to go one link, named by its label and value', async () => {
		await render(LinkRows, { rows });

		const link = page.getByRole('link', { name: 'Timezone Eastern time (New York)' });
		await expect.element(link).toBeVisible();
		await expect.element(link).toHaveAttribute('href', '/timezone');
	});

	it('draws a row with no place to go as a fact, with no link', async () => {
		await render(LinkRows, { rows });

		await expect.element(page.getByText('Preferred pharmacy')).toBeVisible();
		expect(page.getByRole('link').elements()).toHaveLength(1);
	});
});
