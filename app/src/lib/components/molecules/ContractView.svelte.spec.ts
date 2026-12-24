import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ContractView from './ContractView.svelte';

interface SetupOptions {
	prose?: string;
	values?: Record<string, string>;
}

async function setup({
	prose = 'Agreement for {{client_name}} at {{price}}.',
	values = { client_name: 'Jamie', price: '$1,200' }
}: SetupOptions = {}) {
	await render(ContractView, { prose, values });
}

describe('ContractView.svelte', () => {
	it('renders the prose with every merge field placeholder filled in', async () => {
		await setup();

		await expect.element(page.getByText('Agreement for Jamie at $1,200.')).toBeInTheDocument();
	});

	it('renders an unfilled placeholder as blank', async () => {
		await setup({ prose: 'Agreement for {{client_name}}.', values: {} });

		await expect.element(page.getByText('Agreement for .')).toBeInTheDocument();
	});

	it('renders prose with no merge fields unchanged', async () => {
		await setup({ prose: 'Plain prose, no merge fields.', values: {} });

		await expect.element(page.getByText('Plain prose, no merge fields.')).toBeInTheDocument();
	});

	it('draws sections, paragraphs and lists, and no value becomes a section', async () => {
		await setup({
			prose: 'Opening.\n\n## Included\n\nYou get:\n• {{visits}}\n• A birth\n\nAnd care.',
			values: { visits: '## Three visits\nat home' }
		});

		await expect.element(page.getByRole('heading', { level: 3, name: 'Included' })).toBeVisible();
		expect(page.getByRole('listitem').elements().map((item) => item.textContent)).toEqual(['## Three visits\nat home', 'A birth']);
		await expect.element(page.getByText('And care.')).toBeVisible();
		expect(page.getByRole('heading').elements()).toHaveLength(1);
	});

	it('takes the level of the page around it', async () => {
		await render(ContractView, { prose: '## Price', values: {}, headingLevel: 2 });

		await expect.element(page.getByRole('heading', { level: 2, name: 'Price' })).toBeVisible();
	});

	it('names each detail, with no token, where there is no Client yet', async () => {
		await render(ContractView, { prose: 'For {{client_name}}.\n## Price' });

		await expect.element(page.getByText('For Client name.')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Price' })).toBeVisible();
	});
});
