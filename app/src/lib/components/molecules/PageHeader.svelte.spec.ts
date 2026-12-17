import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import PageHeader from './PageHeader.svelte';
import InPanel from '#testing/InPanel.svelte';

const action = createRawSnippet(() => ({ render: () => '<a href="/add">Add a Client</a>' }));
const twoActions = createRawSnippet(() => ({
	render: () => '<div><a href="/find">Find or add a Client</a><a href="/csv">Download CSV</a></div>'
}));

describe('PageHeader', () => {
	it('draws the title as the page heading', async () => {
		await render(PageHeader, { title: 'Clients' });

		await expect.element(page.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
	});

	it('draws the one action beside the heading', async () => {
		await render(PageHeader, { title: 'Clients', actions: action });

		const heading = page.getByRole('heading', { level: 1 }).element().getBoundingClientRect();
		const link = page.getByRole('link', { name: 'Add a Client' }).element().getBoundingClientRect();

		expect(link.left).toBeGreaterThan(heading.right - 1);
	});

	it.each([
		['no action', undefined],
		['one action', action],
		['actions stacked taller than the heading', twoActions]
	])('starts the heading at the top of the row with %s', async (_name, actions) => {
		const { container } = await render(PageHeader, { title: 'Clients', actions });

		const row = container.firstElementChild!.getBoundingClientRect();
		const heading = page.getByRole('heading', { level: 1 }).element().getBoundingClientRect();

		expect(heading.top).toBeGreaterThanOrEqual(row.top);
		expect(heading.top - row.top).toBeLessThan(10);
	});
});

describe('PageHeader in a settings panel (#3617)', () => {
	it('draws the title as a level 2 heading under the screen\'s', async () => {
		await render(InPanel, { props: { component: PageHeader, props: { title: 'Rates' } } });

		await expect.element(page.getByRole('heading', { level: 2, name: 'Rates' })).toBeVisible();
	});
});
