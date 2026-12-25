import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { SignOutOutcome } from '#lib/signOut.js';
import { CONFORMANCE_COMMITMENT } from '#lib/continuum.js';
import PortalShell from './PortalShell.svelte';
import { nameParts, type PortalNavItem } from './PortalShell.types.js';
import '#lib/styles/app.css';

const NAV_ITEMS: PortalNavItem[] = [
	{ label: 'Your care', href: '/care', current: true, icon: 'hand-heart', isInBar: true },
	{ label: 'Messages', href: '/messages', current: false, icon: 'chat-circle', isInBar: true },
	{ label: 'Birth plan', href: '/birth-plan', current: false, icon: 'file-text', isInBar: false },
	{ label: 'Contract', href: '/contract', current: false, icon: 'signature', isInBar: false },
	{ label: 'Invoices', href: '/invoices', current: false, icon: 'receipt', isInBar: true },
	{ label: 'Notifications', href: '/notifications', current: false, icon: 'tray', isInBar: false }
];

async function setupShell({
	practiceName = 'Riverside Doula Collective',
	switcherLabel = 'Riverside Doula Collective, started Mar 12, 2026',
	width = 1440,
	navItems = NAV_ITEMS,
	name = 'Tasha Bell'
} = {}) {
	await page.viewport(width, 900);
	const signOut = vi.fn<() => Promise<SignOutOutcome>>().mockResolvedValue({ ok: true });
	const onOpenFeedback = vi.fn();
	await render(PortalShell, {
		practiceName,
		switcherLabel,
		navItems,
		name,
		accountHref: '/account',
		onOpenFeedback,
		signOut,
		children: (() => {}) as never
	});
	return { signOut, onOpenFeedback };
}

describe('nameParts', () => {
	it('takes the first two words', () => {
		expect(nameParts('  Tasha  Anne Bell ')).toEqual({ first: 'Tasha', last: 'Anne' });
	});

	it('leaves the second empty for one word', () => {
		expect(nameParts('Tasha')).toEqual({ first: 'Tasha', last: '' });
	});
});

describe('PortalShell, wide', () => {
	it('is named after the Practice, never after the product', async () => {
		await setupShell();

		await expect.element(page.getByRole('link', { name: /Riverside Doula Collective/ })).toBeVisible();
		await expect.element(page.getByText('DoulaCloud', { exact: true })).not.toBeInTheDocument();
	});

	it.each(['Your care', 'Messages', 'Birth plan', 'Contract', 'Invoices', 'Notifications'])('offers %s', async (label) => {
		await setupShell();

		await expect.element(page.getByRole('link', { name: label, exact: true })).toBeVisible();
	});

	it('marks where the person is with more than color', async () => {
		await setupShell();

		await expect.element(page.getByRole('link', { name: 'Your care', exact: true })).toHaveAttribute('aria-current', 'page');
	});

	it('opens her account from the foot of the nav', async () => {
		const { signOut, onOpenFeedback } = await setupShell();

		await expect.element(page.getByText('Tasha Bell').first()).toBeVisible();
		await page.getByRole('button', { name: 'Your account, Tasha Bell' }).click();
		await expect.element(page.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/account');
		await expect.element(page.getByRole('link', { name: /Help/ })).not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Tell us what you think' }).click();
		expect(onOpenFeedback).toHaveBeenCalled();

		await page.getByRole('button', { name: 'Your account, Tasha Bell' }).click();
		await page.getByRole('button', { name: 'Sign out' }).click();
		expect(signOut).toHaveBeenCalled();
	});

	it('shows one nav at a time', async () => {
		await setupShell();

		const visible = page
			.getByRole('navigation')
			.all()
			.filter((nav) => nav.element().checkVisibility());
		expect(visible).toHaveLength(1);
	});
});

describe('PortalShell, the footer', () => {
	it('stands on the last line of the panel the page is in', async () => {
		await setupShell();

		const footer = page.getByRole('contentinfo').element();
		const panel = page.getByRole('main').element().parentElement!;
		expect(panel.contains(footer)).toBe(true);
		expect(getComputedStyle(panel).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
		expect(getComputedStyle(footer).paddingInlineStart).toBe('20px');
		expect(panel.getBoundingClientRect().bottom).toBeCloseTo(footer.getBoundingClientRect().bottom, 0);
	});
});

describe('PortalShell, with only what it is given', () => {
	it('draws no name, account link or feedback row when none is given, wide and narrow', async () => {
		for (const width of [1440, CONFORMANCE_COMMITMENT]) {
			await page.viewport(width, 900);
			const screen = await render(PortalShell, {
				practiceName: 'Riverside Doula Collective',
				switcherLabel: 'Riverside Doula Collective',
				navItems: NAV_ITEMS,
				name: '',
				signOut: vi.fn<() => Promise<SignOutOutcome>>().mockResolvedValue({ ok: true }),
				children: (() => {}) as never
			});

			await expect.element(page.getByRole('link', { name: 'Account' })).not.toBeInTheDocument();
			await expect.element(page.getByRole('button', { name: 'Tell us what you think' })).not.toBeInTheDocument();
			await screen.unmount();
		}
	});
});

describe(`PortalShell, narrow (${CONFORMANCE_COMMITMENT}px)`, () => {
	it('puts three places and More in the bar, and no sideways scroll', async () => {
		await setupShell({ width: CONFORMANCE_COMMITMENT });

		for (const label of ['Your care', 'Messages', 'Invoices', 'More']) {
			await expect.element(page.getByRole(label === 'More' ? 'button' : 'link', { name: label, exact: true })).toBeVisible();
		}
		await expect.element(page.getByRole('link', { name: 'Contract', exact: true })).not.toBeInTheDocument();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	it('opens the rest and her account behind More', async () => {
		const { signOut, onOpenFeedback } = await setupShell({ width: CONFORMANCE_COMMITMENT });

		const more = page.getByRole('button', { name: 'More', exact: true });
		await more.click();

		for (const label of ['Birth plan', 'Contract', 'Notifications']) {
			await expect.element(page.getByRole('link', { name: label, exact: true })).toBeVisible();
		}
		await expect.element(page.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/account');
		await page.getByRole('button', { name: 'Tell us what you think' }).click();
		expect(onOpenFeedback).toHaveBeenCalled();

		await more.click();
		await page.getByRole('button', { name: 'Sign out' }).click();
		expect(signOut).toHaveBeenCalled();
	});

	it('closes More when a place in it is pressed', async () => {
		const items = NAV_ITEMS.map((item) => ({ ...item, href: `#${item.label}` }));
		await setupShell({ width: CONFORMANCE_COMMITMENT, navItems: items });

		await page.getByRole('button', { name: 'More', exact: true }).click();
		await page.getByRole('link', { name: 'Contract', exact: true }).click();

		await expect.element(page.getByRole('link', { name: 'Contract', exact: true })).not.toBeInTheDocument();
	});

	it('holds a very long Practice name and Client name without overflowing', async () => {
		await setupShell({
			width: CONFORMANCE_COMMITMENT,
			practiceName: 'Highland Midwifery & Birth Support Collective of Western New York',
			name: 'Anne-Marie Ochieng-Whitfield'
		});

		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});
});
