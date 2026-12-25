import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import '#lib/styles/app.css';
import LinkRows from './LinkRows.svelte';
import type { LinkRow } from './LinkRows.types.js';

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

	it('tells the row it was followed', async () => {
		const onClick = vi.fn();
		await render(LinkRows, { rows: [{ label: 'Visits booked', value: 'Sat Dec 26', href: '#visits', onClick }] });

		await page.getByRole('link').click();

		expect(onClick).toHaveBeenCalledOnce();
	});

	it('draws a value of its own in place of the row text, on a link and on a fact', async () => {
		const value = createRawSnippet<[LinkRow]>((row) => ({ render: () => `<b>${row().label}!</b>` }));

		await render(LinkRows, { rows, value });

		await expect.element(page.getByRole('link', { name: 'Timezone Timezone!' })).toBeVisible();
		await expect.element(page.getByText('Preferred pharmacy!')).toBeVisible();
	});

	it('draws a row with no place to go as a fact, with no link', async () => {
		await render(LinkRows, { rows });

		await expect.element(page.getByText('Preferred pharmacy')).toBeVisible();
		expect(page.getByRole('link').elements()).toHaveLength(1);
	});
});
