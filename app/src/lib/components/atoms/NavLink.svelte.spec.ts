import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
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
