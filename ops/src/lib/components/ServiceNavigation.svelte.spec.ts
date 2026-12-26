import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import ServiceNavigation from './ServiceNavigation.svelte';

const operator = { name: 'Mark Goho', email: 'mark@example.com', hasPasskey: false };

const GROUPS = {
	People: ['Practices', 'Feedback', 'Questions'],
	Money: ['Monthly Credits', 'Unit cost', 'Sales by state', 'Disputes'],
	Signup: ['Signup gate', 'Signup allowlist', 'Legal versions'],
	Releases: ['Flags', 'Segments'],
	Service: ['System', 'Stedi notices', 'Operator log']
};
const PLACES = Object.values(GROUPS).flat();

const OWN_PAGES = [
	['Passkeys', '/passkeys'],
	['Claude connector', '/connector']
] as const;

async function setupNarrow(signOut = vi.fn<() => Promise<void>>().mockResolvedValue()) {
	const onsignedout = vi.fn();
	const { container } = await render(ServiceNavigation, { operator, pathname: '/credits', onsignedout, signOut });
	container.style.cssText = 'container: shell / inline-size; inline-size: 20rem';
	return { onsignedout, signOut };
}

describe('ServiceNavigation', () => {
	it('links the service name home and every place under its heading, in order', async () => {
		await render(ServiceNavigation, { operator, pathname: '/', onsignedout: vi.fn() });

		await expect.element(page.getByRole('link', { name: 'DoulaCloud operations' })).toHaveAttribute('href', '/');
		const menu = page.getByRole('navigation', { name: 'Operations' });
		await expect.poll(() => menu.getByRole('heading').elements().map((heading) => heading.textContent)).toEqual(Object.keys(GROUPS));
		for (const [heading, labels] of Object.entries(GROUPS)) {
			const links = menu.getByRole('list', { name: heading }).getByRole('link');
			expect(links.elements().map((link) => link.textContent.trim())).toEqual(labels);
		}
		await expect.element(menu.getByRole('link', { name: 'Unit cost' })).toHaveAttribute('href', '/costs');
	});

	it('keeps the operator’s own pages under the name', async () => {
		await render(ServiceNavigation, { operator, pathname: '/', onsignedout: vi.fn() });

		await page.getByRole('button', { name: 'Your account, Mark Goho' }).click();

		for (const [label, href] of OWN_PAGES) {
			await expect.element(page.getByRole('link', { name: label })).toHaveAttribute('href', href);
		}
	});

	it('marks no section current on the home page', async () => {
		await render(ServiceNavigation, { operator, pathname: '/', onsignedout: vi.fn() });

		await expect.element(page.getByRole('link', { name: 'Practices' })).not.toHaveAttribute('aria-current');
	});

	it('marks the section the page is in, and only that one', async () => {
		await render(ServiceNavigation, { operator, pathname: '/credits', onsignedout: vi.fn() });

		await expect.element(page.getByRole('link', { name: 'Monthly Credits' })).toHaveAttribute('aria-current', 'page');
		await expect.element(page.getByRole('link', { name: 'Practices' })).not.toHaveAttribute('aria-current');
	});

	it('keeps the section marked on a page inside it', async () => {
		await render(ServiceNavigation, { operator, pathname: '/practices/p-1/refund', onsignedout: vi.fn() });

		await expect.element(page.getByRole('link', { name: 'Practices' })).toHaveAttribute('aria-current', 'page');
	});

	it('does not mistake a longer first segment for a section', async () => {
		await render(ServiceNavigation, { operator, pathname: '/signup-gates', onsignedout: vi.fn() });

		await expect.element(page.getByRole('link', { name: 'Signup gate' })).not.toHaveAttribute('aria-current');
	});

	it('shows no section and no sign out when nobody is signed in', async () => {
		await render(ServiceNavigation, { operator: undefined, pathname: '/sign-in', onsignedout: vi.fn() });

		await expect.element(page.getByText('DoulaCloud operations')).toBeVisible();
		await expect.element(page.getByRole('navigation')).not.toBeInTheDocument();
		await expect.element(page.getByRole('link')).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
	});

	it('ends the session and hands back when Sign out is pressed', async () => {
		const onsignedout = vi.fn();
		const signOut = vi.fn<() => Promise<void>>().mockResolvedValue();
		await render(ServiceNavigation, { operator, pathname: '/', onsignedout, signOut });

		await page.getByRole('button', { name: 'Your account, Mark Goho' }).click();
		await page.getByRole('button', { name: 'Sign out' }).click();

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalledOnce());
		expect(signOut).toHaveBeenCalledOnce();
	});

	it('says so, and stays signed in, when ending the session fails', async () => {
		const onsignedout = vi.fn();
		const signOut = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('down'));
		await render(ServiceNavigation, { operator, pathname: '/', onsignedout, signOut });

		await page.getByRole('button', { name: 'Your account, Mark Goho' }).click();
		await page.getByRole('button', { name: 'Sign out' }).click();

		await expect.element(page.getByText('Sorry, there is a problem with the service. Try again later.')).toBeVisible();
		expect(onsignedout).not.toHaveBeenCalled();
	});

	describe('where the shell is narrow', () => {
		it('opens every section and Sign out from a Menu, and shuts it on the page a link chose', async () => {
			await setupNarrow();

			await page.getByRole('button', { name: 'Menu' }).click();

			const links = page.getByRole('dialog', { name: 'Menu' }).getByRole('link');
			await expect.poll(() => links.elements().map((link) => link.textContent.trim())).toEqual([...PLACES, ...OWN_PAGES.map(([label]) => label)]);
			await expect.element(page.getByRole('link', { name: 'Monthly Credits' })).toHaveAttribute('aria-current', 'page');
			const system = page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'System' });
			system.element().addEventListener('click', (event) => event.preventDefault());
			await system.click();
			await expect.element(page.getByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
		});

		it('ends the session from the Menu', async () => {
			const { onsignedout, signOut } = await setupNarrow();

			await page.getByRole('button', { name: 'Menu' }).click();
			await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Sign out' }).click();

			await vi.waitFor(() => expect(onsignedout).toHaveBeenCalledOnce());
			expect(signOut).toHaveBeenCalledOnce();
		});
	});
});
