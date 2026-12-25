import '#lib/styles/app.css';
import { createRawSnippet, type ComponentProps } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PanelHeader from './PanelHeader.svelte';

const lead = createRawSnippet(() => ({ render: () => '<span>QD</span>' }));
const actions = createRawSnippet(() => ({ render: () => '<a href="/record">Open record</a>' }));

type SetupOptions = Partial<ComponentProps<typeof PanelHeader>>;

async function setup(overrides: SetupOptions = {}) {
	await render(PanelHeader, { name: 'Quinn Dunmore', lead, ...overrides });
}

describe('PanelHeader.svelte', () => {
	it('names the panel with a level 2 heading', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 2, name: 'Quinn Dunmore' })).toBeVisible();
	});

	it('draws no lead where the name stands alone, as a Practice does', async () => {
		await setup({ lead: undefined });

		await expect.element(page.getByRole('heading', { level: 2, name: 'Quinn Dunmore' })).toBeVisible();
		await expect.element(page.getByText('QD', { exact: true })).not.toBeInTheDocument();
	});

	it('shows the line, the badge and the actions when given', async () => {
		await setup({
			line: '30 weeks, due Feb 20',
			badge: { label: '62 days overdue', variant: 'error' },
			actions
		});

		await expect.element(page.getByText('30 weeks, due Feb 20')).toBeVisible();
		await expect.element(page.getByText('62 days overdue')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Open record' })).toBeVisible();
	});

	it('draws only the name and the lead when nothing else is given', async () => {
		await setup();

		await expect.element(page.getByRole('link')).not.toBeInTheDocument();
		await expect.element(page.getByText('QD', { exact: true })).toBeVisible();
	});

	it('takes focus when asked, so the change of choice is announced', async () => {
		await setup({ isFocusedOnAppear: true });

		await expect.element(page.getByRole('heading', { name: 'Quinn Dunmore' })).toHaveFocus();
	});

	it('keeps a long name inside 320px', async () => {
		await page.viewport(320, 640);
		await setup({
			name: 'Persephone Adeyemi-Wollstonecraft-Featherstonehaugh',
			badge: { label: '62 days overdue', variant: 'error' },
			actions
		});
		const heading = page.getByRole('heading').element();

		expect(heading.getBoundingClientRect().right).toBeLessThanOrEqual(320);
	});

	it.each([
		['the name alone', { lead: undefined }],
		['a line and a badge', { line: '30 weeks, due Feb 20', badge: { label: 'Unsigned', variant: 'warning' } }],
		['actions', { line: '30 weeks, due Feb 20', actions }]
	] satisfies [string, SetupOptions][])("fills the shell's first row and no more with %s", async (_name, overrides) => {
		await page.viewport(1440, 900);
		document.documentElement.style.setProperty('--first-row-block-size', 'var(--shell-first-row)');
		await setup(overrides);
		const header = page.getByRole('heading').element().closest('.header')!.getBoundingClientRect();
		document.documentElement.style.removeProperty('--first-row-block-size');

		expect(header.height).toBeCloseTo(64, 0);
	});
});
