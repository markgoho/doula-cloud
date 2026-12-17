import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import '#lib/styles/app.css';
import NavLink from './NavLink.svelte';

describe('NavLink', () => {
	it('is a link to its place', async () => {
		await render(NavLink, { href: '/clients', label: 'Clients', icon: 'users' });

		await expect.element(page.getByRole('link', { name: 'Clients' })).toHaveAttribute('href', '/clients');
	});

	it('says the current place to a screen reader', async () => {
		await render(NavLink, { href: '/clients', label: 'Clients', icon: 'users', current: true });

		await expect.element(page.getByRole('link', { name: 'Clients' })).toHaveAttribute('aria-current', 'page');
	});

	it('leaves a resting place unmarked', async () => {
		await render(NavLink, { href: '/clients', label: 'Clients', icon: 'users' });

		await expect.element(page.getByRole('link', { name: 'Clients' })).not.toHaveAttribute('aria-current');
	});

	it('draws a number at the end of the row when it is given one', async () => {
		await render(NavLink, { href: '/', label: 'Overview', icon: 'house', count: 4 });

		await expect.element(page.getByRole('link', { name: 'Overview 4' })).toBeVisible();
	});

	it('is a button, with its state, when it has no place to go', async () => {
		const onClick = vi.fn();
		await render(NavLink, { label: 'More', icon: 'dots-three', variant: 'tab', expanded: false, onClick });

		const more = page.getByRole('button', { name: 'More' });
		await more.click();

		await expect.element(more).toHaveAttribute('aria-expanded', 'false');
		expect(onClick).toHaveBeenCalled();
	});

	it('meets the 44px target in every form', async () => {
		await render(NavLink, { href: '/', label: 'Settings', icon: 'gear', variant: 'sheet' });

		expect(page.getByRole('link', { name: 'Settings' }).element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
	});
});

async function setupFolded(properties: { count?: number } = {}) {
	await page.viewport(1440, 900);
	await render(NavLink, { href: '/clients', label: 'Clients', icon: 'users', folded: true, ...properties });
	const link = page.getByRole('link', { name: 'Clients' });
	link.element().style.inlineSize = '3rem';
	return link;
}

/*
 * A tip is aria-hidden (the link's own name already says it) and is in
 * the top layer, so it has no accessible query: the one element that
 * matches `[popover]` is the fact being asserted.
 */
function openTip(): HTMLElement | null {
	return document.querySelector<HTMLElement>('[popover]:popover-open');
}

describe('NavLink folded', () => {
	it('keeps its name for assistive technology while showing the icon alone', async () => {
		const link = await setupFolded();

		await expect.element(link).toBeVisible();
		expect(page.getByText('Clients').first().element().getBoundingClientRect().width).toBeLessThanOrEqual(1);
	});

	it('shows its name in a tip on hover and takes it away on leaving', async () => {
		const link = await setupFolded();

		await link.hover();
		expect(openTip()?.textContent).toBe('Clients');

		await userEvent.unhover(link);
		expect(openTip()).toBeNull();
	});

	it('shows its name on keyboard focus and takes it away on blur', async () => {
		const link = await setupFolded();

		link.element().focus();
		expect(openTip()?.textContent).toBe('Clients');

		link.element().blur();
		expect(openTip()).toBeNull();
	});

	it('is dismissed with Escape while the pointer is still over it', async () => {
		const link = await setupFolded();

		await link.hover();
		expect(openTip()).not.toBeNull();

		await userEvent.keyboard('{Escape}');
		expect(openTip()).toBeNull();
	});

	it('is not dismissed by another key', async () => {
		const link = await setupFolded();

		await link.hover();
		await userEvent.keyboard('{Shift}');

		expect(openTip()).not.toBeNull();
	});

	it('stays while the pointer is over the tip itself', async () => {
		const link = await setupFolded();

		await link.hover();
		await page.elementLocator(openTip()!).hover();

		expect(openTip()).not.toBeNull();
	});

	it('keeps a count visible at the icon', async () => {
		await setupFolded({ count: 4 });

		await expect.element(page.getByText('4', { exact: true })).toBeVisible();
	});

	it('shows no tip when it is not folded', async () => {
		await render(NavLink, { href: '/clients', label: 'Clients', icon: 'users' });

		await page.getByRole('link', { name: 'Clients' }).hover();

		expect(openTip()).toBeNull();
	});

	it('draws no tip for a touch', async () => {
		const link = await setupFolded();

		link.element().dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));

		expect(openTip()).toBeNull();
	});

	it('shows a button its tip too, and closes it when pressed', async () => {
		const onClick = vi.fn();
		await page.viewport(1440, 900);
		await render(NavLink, { label: 'Expand', icon: 'sidebar-simple', folded: true, onClick });

		const button = page.getByRole('button', { name: 'Expand' });
		await button.hover();
		expect(openTip()?.textContent).toBe('Expand');

		await button.click();
		expect(onClick).toHaveBeenCalled();
		expect(openTip()).toBeNull();
	});
});
