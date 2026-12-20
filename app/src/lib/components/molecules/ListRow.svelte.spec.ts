import '#lib/styles/app.css';
import { createRawSnippet, type ComponentProps } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { defined } from '#testing/defined.js';
import { render } from 'vitest-browser-svelte';
import ListRow from './ListRow.svelte';

const lead = createRawSnippet(() => ({ render: () => '<span>MB</span>' }));

type SetupOptions = Partial<ComponentProps<typeof ListRow>>;

async function setup(overrides: SetupOptions = {}) {
	const onClick = vi.fn((event: MouseEvent) => event.preventDefault());
	await render(ListRow, { href: '/invoices/1', name: 'Millie Boyd', lead, onClick, ...overrides });
	return { onClick };
}

describe('ListRow.svelte', () => {
	it('is one link named by its name, status and amount', async () => {
		await setup({ status: 'Due Dec 29', amount: '$750' });

		await expect
			.element(page.getByRole('link', { name: 'Millie Boyd Due Dec 29 $750' }))
			.toHaveAttribute('href', '/invoices/1');
	});

	it('draws no lead where the name stands alone, as a Practice does', async () => {
		await setup({ lead: undefined, status: 'Jamie Owner, 1 Staff member' });

		await expect.element(page.getByRole('link', { name: 'Millie Boyd Jamie Owner, 1 Staff member' })).toBeVisible();
		await expect.element(page.getByText('MB', { exact: true })).not.toBeInTheDocument();
	});

	it('draws a badge under the status, inside the one link', async () => {
		await setup({ status: 'Mark Goho', badge: { label: 'Deletion asked for', variant: 'warning' } });

		await expect.element(page.getByRole('link', { name: 'Millie Boyd Mark Goho Deletion asked for' })).toBeVisible();
	});

	it('is one button named the same way when it leads nowhere, and does its act', async () => {
		const { onClick } = await setup({ href: undefined, status: 'Birth, due Jan 4' });

		const row = page.getByRole('button', { name: 'Millie Boyd Birth, due Jan 4' });
		await expect.element(row).toHaveAttribute('type', 'button');
		await row.click();
		expect(onClick).toHaveBeenCalledOnce();
	});

	it('keeps a badge inside the one button', async () => {
		await setup({ href: undefined, status: 'Birth', badge: { label: 'Needs a Doula', variant: 'warning' } });

		await expect.element(page.getByRole('button')).toHaveTextContent('Needs a Doula');
	});

	it('says which row is chosen with aria-current', async () => {
		await setup({ isCurrent: true });

		await expect.element(page.getByRole('link')).toHaveAttribute('aria-current', 'true');
	});

	it('draws the chosen row white on the ground and the others with no tint', async () => {
		await setup({ isCurrent: true });
		const chosen = getComputedStyle(page.getByRole('link').element()).backgroundColor;
		await setup();
		const [, other] = page.getByRole('link').elements();

		expect(chosen).not.toBe('rgba(0, 0, 0, 0)');
		expect(getComputedStyle(defined(other)).backgroundColor).toBe('rgba(0, 0, 0, 0)');
	});

	it('draws an overdue amount in red', async () => {
		await setup({ amount: '$1,000', isAmountOverdue: true });
		const amount = page.getByText('$1,000').element();

		expect(getComputedStyle(amount).color).not.toBe(getComputedStyle(page.getByText('Millie Boyd').element()).color);
	});

	it('runs the click handler', async () => {
		const { onClick } = await setup();

		await page.getByRole('link').click();

		expect(onClick).toHaveBeenCalledOnce();
	});

	it('keeps a long name inside the row at 320px', async () => {
		await page.viewport(320, 640);
		await setup({ name: 'Persephone Adeyemi-Wollstonecraft-Featherstonehaugh', status: 'Away, no backup', amount: '$12,450' });
		const link = page.getByRole('link').element();

		expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
	});
});
