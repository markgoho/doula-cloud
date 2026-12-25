import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Tabs from './Tabs.svelte';
import '#lib/styles/app.css';

const names = ['Offers', 'Doula fees', 'Birth outcome'];
const tabsOf = (shown: string) => names.map((label) => ({ href: `#${label}`, label, current: label === shown }));
const link = (name: string) => page.getByRole('link', { name });
const line = (name: string) => getComputedStyle(link(name).element()).borderBlockEndColor;
const widths = () => names.map((name) => link(name).element().getBoundingClientRect().width);

describe('Tabs', () => {
	it('names the row and marks the shown part', async () => {
		await render(Tabs, { label: 'Doulas', tabs: tabsOf('Doula fees') });

		await expect.element(page.getByRole('navigation', { name: 'Doulas' })).toBeVisible();
		await expect.element(link('Doula fees')).toHaveAttribute('aria-current', 'page');
		await expect.element(link('Offers')).not.toHaveAttribute('aria-current');
	});

	it('marks the shown part with a line, and keeps every size when it changes', async () => {
		const screen = await render(Tabs, { label: 'Doulas', tabs: tabsOf('Offers') });
		const before = widths();

		expect(line('Offers')).not.toBe(line('Doula fees'));
		await screen.rerender({ tabs: tabsOf('Doula fees') });
		expect(widths()).toEqual(before);
	});

	it('takes a second line in a narrow space, never a sideways scroll', async () => {
		const screen = await render(Tabs, { label: 'Doulas', tabs: tabsOf('Offers') });
		screen.container.style.inlineSize = '12rem';

		const tops = names.map((name) => link(name).element().getBoundingClientRect().top);
		expect(new Set(tops).size).toBeGreaterThan(1);
		expect(screen.container.scrollWidth).toBeLessThanOrEqual(screen.container.clientWidth);
	});

	it('hands a press to the caller', async () => {
		const onClick = vi.fn((event: MouseEvent) => event.preventDefault());
		await render(Tabs, { label: 'Show', tabs: [{ href: '#care', label: 'Care', current: 'true', onClick }] });

		await link('Care').click();
		expect(onClick).toHaveBeenCalledOnce();
		await expect.element(link('Care')).toHaveAttribute('aria-current', 'true');
	});
});
