import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import RecordPanels, { type Panel } from './RecordPanels.svelte';

const act = createRawSnippet(() => ({ render: () => '<button type="button">End care</button>' }));

const panels: Panel[] = [
	{
		id: 'care',
		heading: 'Care',
		status: 'Active',
		statusId: 'care-status',
		act,
		gist: { text: 'Nobody on call tonight', tone: 'attention' },
		rows: [
			{ name: 'Visits', icon: 'calendar-blank', href: '#visits', value: 'Dec 20' },
			{ name: 'On call', icon: 'phone-call', href: '#on-call', value: 'Nobody on call tonight', tone: 'attention' },
			{ name: 'Birth Plan', icon: 'clipboard-text', href: '#birth-plan' }
		]
	},
	{
		id: 'billing',
		heading: 'Billing',
		gist: { text: '$750.00 overdue', tone: 'overdue' },
		rows: [{ name: 'Invoices', icon: 'receipt', href: '#invoices', value: '$750.00 overdue', tone: 'overdue' }]
	},
	{
		id: 'doulas',
		heading: 'Doulas',
		headingId: 'doulas-heading',
		gist: { text: 'Priya Raman' },
		rows: [{ name: 'Priya Raman', avatar: { personId: 'priya' } }]
	}
];

async function setupWide(properties: { panels: Panel[]; picked?: string }) {
	const screen = await render(RecordPanels, properties);
	screen.container.style.inlineSize = '80rem';
	return screen;
}

describe('RecordPanels', () => {
	it('draws each panel with its heading, status and act', async () => {
		await setupWide({ panels });

		await expect.element(page.getByRole('heading', { name: 'Care' })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Billing' })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Doulas' })).toHaveAttribute('id', 'doulas-heading');
		await expect.element(page.getByText('Active')).toHaveAttribute('id', 'care-status');
		await expect.element(page.getByRole('button', { name: 'End care' })).toBeVisible();
	});

	it('draws a row as its name, a link, then its value', async () => {
		await setupWide({ panels });

		const link = page.getByRole('link', { name: 'Invoices' });
		await expect.element(link).toHaveAttribute('href', '#invoices');
		await expect.element(link).toHaveAccessibleDescription('$750.00 overdue');
		await expect.element(page.getByRole('link', { name: 'Birth Plan' })).toHaveAccessibleDescription('');
	});

	it('draws a person as text, not a link', async () => {
		await setupWide({ panels });

		expect(page.getByRole('link', { name: 'Priya Raman' }).elements()).toHaveLength(0);
		await expect.element(page.getByText('Priya Raman', { exact: true }).last()).toBeVisible();
	});

	it('draws a folded panel as one line that names it and says what matters most', async () => {
		const { container } = await setupWide({ panels });

		const summaries = [...container.querySelectorAll('summary')].map((summary) => summary.textContent.replaceAll(/\s+/g, ' ').trim());
		expect(summaries).toEqual(['Care Nobody on call tonight', 'Billing $750.00 overdue', 'Doulas Priya Raman']);
	});

	it('draws a panel with no line of its own as its name alone', async () => {
		const { container } = await render(RecordPanels, { panels: [{ id: 'care', heading: 'Care', rows: [] }] });

		expect(container.querySelector('summary')?.textContent.trim()).toBe('Care');
	});

	it('gives way to the names of the open row\'s panel, the open one marked', async () => {
		await setupWide({ panels, picked: 'on-call' });

		const nav = page.getByRole('navigation', { name: 'Care' });
		await expect.element(nav.getByRole('link', { name: 'Visits' })).toBeVisible();
		await expect.element(nav.getByRole('link', { name: 'On call' })).toHaveAttribute('aria-current', 'page');
		expect(page.getByRole('link', { name: 'Invoices' }).elements()).toHaveLength(0);
	});

	it('leaves the names out where the open row is the only one to pick', async () => {
		await setupWide({ panels, picked: 'invoices' });

		expect(page.getByRole('navigation').elements()).toHaveLength(0);
		expect(page.getByRole('link').elements()).toHaveLength(0);
	});

	it('keeps the panels where the open id belongs to no row', async () => {
		await setupWide({ panels, picked: 'messages' });

		expect(page.getByRole('navigation').elements()).toHaveLength(0);
		await expect.element(page.getByRole('link', { name: 'Invoices' })).toBeVisible();
	});
});
