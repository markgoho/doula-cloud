import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { PracticeOption } from '#lib/components/molecules/PracticeSwitcher.types.js';
import type { SignOutOutcome } from '#lib/signOut.js';
import StaffShell from './StaffShell.svelte';
import { placesInBar, type StaffNavItem } from './StaffShell.types.js';
// The app's whole cascade, not the tokens alone: where a panel lands
// turns on its border-box width, and `border-box` is reset.css's (#2151).
import '#lib/styles/app.css';

const NAV_ITEMS: StaffNavItem[] = [
	{ label: 'Overview', href: '/overview', icon: 'house', group: 'daily', current: true },
	{ label: 'Clients', href: '/clients', icon: 'users', group: 'daily', current: false },
	{ label: 'On call', href: '/on-call', icon: 'phone-call', group: 'daily', current: false },
	{ label: 'Schedule', href: '/schedule', icon: 'calendar-blank', group: 'daily', current: false },
	{ label: 'Invoices', href: '/invoices', icon: 'receipt', group: 'daily', current: false },
	{ label: 'Contracts', href: '/contracts', icon: 'signature', group: 'practice', current: false },
	{ label: 'Staff', href: '/staff', icon: 'identification-card', group: 'practice', current: false },
	{ label: 'Credits', href: '/credits', icon: 'coins', group: 'practice', current: false },
	{ label: 'Settings', href: '/settings', icon: 'gear', group: 'practice', current: false }
];

const PRACTICES: PracticeOption[] = [
	{ practiceId: 'p1', practiceName: 'Riverside Doula Collective', roles: ['owner'], employmentType: 'employee', href: '/p1' },
	{ practiceId: 'p2', practiceName: 'Finger Lakes Birth Support', roles: ['doula'], employmentType: 'contractor', href: '/p2' }
];

/*
 * The viewport is pinned in every setup rather than left to the runner's
 * default. The shell has one floor and both navs are always in the document
 * with one display:none, so a default narrower than 48rem makes every
 * assertion about the left nav fail for a reason that has nothing to do
 * with it.
 */
const WIDE = [1440, 900] as const;
const NARROW = [390, 844] as const;

const pageContent = createRawSnippet(() => ({ render: () => '<p>The page</p>' }));

const findContent = createRawSnippet(() => ({ render: () => '<input type="search" aria-label="Find a Client">' }));

async function setup({
	viewport = WIDE,
	practices = PRACTICES,
	navItems = NAV_ITEMS,
	onOpenFeedback,
	hasFind = false
}: {
	viewport?: readonly [number, number];
	practices?: PracticeOption[];
	navItems?: StaffNavItem[];
	onOpenFeedback?: () => void;
	hasFind?: boolean;
} = {}) {
	await page.viewport(...viewport);
	const signOut = vi.fn<() => Promise<SignOutOutcome>>().mockResolvedValue({ ok: true });
	await render(StaffShell, {
		navItems,
		practices,
		currentPracticeId: 'p1',
		firstName: 'Mark',
		lastName: 'Goho',
		email: 'mark@example.test',
		accountHref: '/account',
		helpHref: 'https://doula.cloud/help/run-a-team/overview',
		onOpenFeedback,
		signOut,
		...(hasFind && { find: findContent }),
		children: pageContent
	});
	return { signOut };
}

describe('placesInBar', () => {
	it('takes the first four places, daily ones first', () => {
		expect(placesInBar(NAV_ITEMS).map((item) => item.label)).toEqual(['Overview', 'Clients', 'On call', 'Schedule']);
	});

	it('fills the bar from the Practice group when there are few daily places', () => {
		const fewDaily = NAV_ITEMS.filter((item) => ['Overview', 'Contracts', 'Staff', 'Credits', 'Settings'].includes(item.label));

		expect(placesInBar(fewDaily).map((item) => item.label)).toEqual(['Overview', 'Contracts', 'Staff', 'Credits']);
	});
});

describe('StaffShell, wide', () => {
	it('carries the lockup and the page', async () => {
		await setup();

		await expect.element(page.getByText('DoulaCloud').first()).toBeVisible();
		await expect.element(page.getByText('The page')).toBeVisible();
	});

	it.each(NAV_ITEMS.map((item) => item.label))('offers %s', async (label) => {
		await setup();

		await expect.element(page.getByRole('link', { name: label })).toBeVisible();
	});

	it('marks the current place with more than color', async () => {
		await setup();

		await expect.element(page.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
	});

	it('puts the daily places before the Practice, and the rest under its name', async () => {
		await setup();
		const nav = page.getByRole('navigation', { name: 'Practice' });
		const text = nav.element().textContent;

		expect(text.indexOf('Invoices')).toBeLessThan(text.indexOf('Riverside Doula Collective'));
		expect(text.indexOf('Riverside Doula Collective')).toBeLessThan(text.indexOf('Contracts'));
	});

	it('carries sign-out behind the account at the foot', async () => {
		const { signOut } = await setup();

		await page.getByRole('button', { name: 'Your account, Mark Goho' }).click();
		await page.getByRole('button', { name: 'Sign out' }).click();

		expect(signOut).toHaveBeenCalled();
	});

	it('names the Practice as a switcher when the person is in several', async () => {
		await setup();

		await page.getByRole('button', { name: 'Riverside Doula Collective' }).click();

		await expect.element(page.getByRole('link', { name: /Finger Lakes Birth Support/ })).toBeVisible();
	});

	it('names the Practice as plain text when there is one', async () => {
		await setup({ practices: PRACTICES.slice(0, 1) });

		await expect.element(page.getByText('Riverside Doula Collective').first()).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Riverside Doula Collective' })).not.toBeInTheDocument();
	});

	it('keeps the account in view and scrolls the list in a short window', async () => {
		await setup({ viewport: [1440, 360] });
		const account = page.getByRole('button', { name: 'Your account, Mark Goho' }).element().getBoundingClientRect();
		const list = page.getByRole('navigation', { name: 'Practice' }).element().parentElement!;

		expect(account.bottom).toBeLessThanOrEqual(360);
		expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
	});
});

describe('StaffShell, narrow', () => {
	it('draws a bar with four places and More, and no left nav', async () => {
		await setup({ viewport: NARROW });
		const bar = page.getByRole('navigation', { name: 'Practice' });

		for (const label of ['Overview', 'Clients', 'On call', 'Schedule']) {
			await expect.element(bar.getByRole('link', { name: label })).toBeVisible();
		}
		await expect.element(bar.getByRole('button', { name: 'More' })).toBeVisible();
		await expect.element(bar.getByRole('link', { name: 'Invoices' })).not.toBeInTheDocument();
	});

	it.each([320, 390])('names the Practice above the page at %ipx, and switches from there, for a person in several (#3759)', async (width) => {
		const name = 'Highland Midwifery & Birth Support Collective of Western New York';
		await setup({
			viewport: [width, 640],
			practices: [{ ...PRACTICES[0]!, practiceName: name }, PRACTICES[1]!]
		});
		const row = page.getByRole('banner');
		const current = row.getByRole('button', { name });

		await expect.element(current).toBeVisible();
		const [outer, inner] = [row.element().getBoundingClientRect(), current.element().getBoundingClientRect()];
		expect(inner.bottom).toBeLessThanOrEqual(outer.bottom);
		expect(inner.right).toBeLessThanOrEqual(width);
		expect(page.getByRole('main').element().getBoundingClientRect().top).toBeGreaterThanOrEqual(outer.bottom);

		await current.click();
		await expect.element(row.getByRole('link', { name: 'Finger Lakes Birth Support' })).toHaveAttribute('href', '/p2');
	});

	it('draws nothing above the page for a person in one Practice', async () => {
		await setup({ viewport: NARROW, practices: [PRACTICES[0]!] });

		await expect.element(page.getByRole('navigation', { name: 'Practice' })).toBeVisible();
		expect(page.getByRole('banner').elements()).toHaveLength(0);
		expect(page.getByRole('main').element().getBoundingClientRect().top).toBe(0);
	});

	it('is shut until More is pressed', async () => {
		await setup({ viewport: NARROW });

		await expect.element(page.getByRole('dialog', { name: 'More' })).not.toBeInTheDocument();
	});

	it('opens More with the rest of the nav in it', async () => {
		await setup({ viewport: NARROW });

		await page.getByRole('button', { name: 'More' }).click();
		const more = page.getByRole('dialog', { name: 'More' });

		for (const label of ['Invoices', 'Contracts', 'Staff', 'Credits', 'Settings']) {
			await expect.element(more.getByRole('link', { name: label })).toBeVisible();
		}
	});

	it.each([
		['one Practice', [PRACTICES[0]!]],
		['several Practices', PRACTICES]
	])('keeps Account, Help, feedback and Sign out on screen in More, for %s', async (_name, practices) => {
		const { signOut } = await setup({ viewport: [320, 640], practices, onOpenFeedback: vi.fn() });
		await page.getByRole('button', { name: 'More' }).click();
		const more = page.getByRole('dialog', { name: 'More' });

		await expect.element(more.getByRole('button', { name: /^Your account/ })).not.toBeInTheDocument();
		for (const row of [
			more.getByRole('link', { name: 'Account' }),
			more.getByRole('link', { name: 'Help (opens in new tab)' }),
			more.getByRole('button', { name: 'Tell us what you think' }),
			more.getByRole('button', { name: 'Sign out' })
		]) {
			await expect.element(row).toBeVisible();
			const box = row.element().getBoundingClientRect();
			expect(box.top).toBeGreaterThanOrEqual(0);
			expect(box.bottom).toBeLessThanOrEqual(640);
		}
		await more.getByRole('button', { name: 'Sign out' }).click();
		expect(signOut).toHaveBeenCalled();
	});

	it('opens the Practice switcher in More on screen', async () => {
		await setup({ viewport: [320, 640] });
		await page.getByRole('button', { name: 'More' }).click();
		await page.getByRole('dialog', { name: 'More' }).getByRole('button', { name: 'Riverside Doula Collective' }).click();

		const other = page.getByRole('link', { name: /Finger Lakes Birth Support/ });
		await expect.element(other).toBeVisible();
		const box = other.element().getBoundingClientRect();
		expect(box.top).toBeGreaterThanOrEqual(0);
		expect(box.bottom).toBeLessThanOrEqual(640);
		expect(box.left).toBeGreaterThanOrEqual(0);
		expect(box.right).toBeLessThanOrEqual(320);
	});

	it('shuts More on Escape and hands focus back to it', async () => {
		await setup({ viewport: NARROW });
		const trigger = page.getByRole('button', { name: 'More' });

		await trigger.click();
		await userEvent.keyboard('{Escape}');

		await expect.element(page.getByRole('dialog', { name: 'More' })).not.toBeInTheDocument();
		await expect.element(trigger).toHaveFocus();
	});

	it('shuts More when a place in it is followed', async () => {
		await setup({ viewport: NARROW });
		await page.getByRole('button', { name: 'More' }).click();
		const invoices = page.getByRole('dialog', { name: 'More' }).getByRole('link', { name: 'Invoices' });
		invoices.element().addEventListener('click', (event) => event.preventDefault());

		await invoices.click();

		await expect.element(page.getByRole('dialog', { name: 'More' })).not.toBeInTheDocument();
	});

	it('marks More as the current place when the current one is behind it', async () => {
		await setup({
			viewport: NARROW,
			navItems: NAV_ITEMS.map((item) => ({ ...item, current: item.label === 'Settings' }))
		});

		await expect.element(page.getByRole('button', { name: 'More' })).toBeVisible();
		expect(page.getByRole('button', { name: 'More' }).element().classList.contains('current')).toBe(true);
	});

	it('shuts More before the feedback form opens', async () => {
		const onOpenFeedback = vi.fn();
		await setup({ viewport: NARROW, onOpenFeedback });
		await page.getByRole('button', { name: 'More' }).click();

		await page.getByRole('dialog', { name: 'More' }).getByRole('button', { name: 'Tell us what you think' }).click();

		expect(onOpenFeedback).toHaveBeenCalled();
		await expect.element(page.getByRole('dialog', { name: 'More' })).not.toBeInTheDocument();
	});

	it('leaves the bar a bottom edge that does not cover the end of the page', async () => {
		await setup({ viewport: [320, 640] });
		const bar = page.getByRole('navigation', { name: 'Practice' }).element().getBoundingClientRect();

		expect(bar.bottom).toBeLessThanOrEqual(640);
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
	});
});

describe('StaffShell, with no section', () => {
	it('draws no More, and keeps the lockup and the account in a slim bar', async () => {
		await setup({ viewport: NARROW, navItems: [] });

		await expect.element(page.getByRole('button', { name: 'More' })).not.toBeInTheDocument();
		await expect.element(page.getByText('DoulaCloud').last()).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Your account, Mark Goho' })).toBeVisible();
	});
});

function navWidth(): number {
	return document.querySelector('header.side')!.getBoundingClientRect().width;
}

describe('the folded nav (#3612)', () => {
	const KEY = 'doulacloud.navFolded';

	beforeEach(() => {
		localStorage.removeItem(KEY);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		localStorage.removeItem(KEY);
	});

	it('folds to icons when Collapse is pressed, and opens again when Expand is', async () => {
		await setup();
		const open = navWidth();

		await page.getByRole('button', { name: 'Collapse' }).click();
		expect(navWidth()).toBeLessThan(open / 2);
		await expect.element(page.getByRole('link', { name: 'Clients' }).first()).toBeVisible();

		await page.getByRole('button', { name: 'Expand' }).click();
		expect(navWidth()).toBe(open);
		await expect.element(page.getByRole('button', { name: 'Collapse' })).toBeVisible();
	});

	it('keeps every icon where it was when it folds', async () => {
		await setup();
		const clients = () => page.getByRole('link', { name: 'Clients' }).first().element().querySelector('svg')!.getBoundingClientRect();
		const before = clients();

		await page.getByRole('button', { name: 'Collapse' }).click();
		const after = clients();

		expect(after.left).toBe(before.left);
		expect(after.top).toBe(before.top);
	});

	it('keeps every row and icon in place when a short window gives the list a scrollbar', async () => {
		localStorage.setItem(KEY, '1');
		await setup();
		const link = page.getByRole('link', { name: 'Clients' }).first().element();
		const boxes = () =>
			[link, link.querySelector('svg')!].map((element) => {
				const { left, top, width, height } = element.getBoundingClientRect();
				return { left, top, width, height };
			});
		const before = boxes();

		// The test browser hides scrollbars; a border takes the same room from the list.
		document.querySelector<HTMLElement>('.places')!.style.borderInlineEnd = '10px solid';

		expect(boxes()).toEqual(before);
	});

	it('remembers the choice on this device, drawing it folded from the first frame', async () => {
		await setup();
		await page.getByRole('button', { name: 'Collapse' }).click();
		expect(localStorage.getItem(KEY)).toBe('1');

		await setup();

		await expect.element(page.getByRole('button', { name: 'Expand' }).first()).toBeVisible();
	});

	it('remembers an opened nav too', async () => {
		localStorage.setItem(KEY, '1');
		await setup();

		await page.getByRole('button', { name: 'Expand' }).click();

		expect(localStorage.getItem(KEY)).toBe('0');
	});

	it('stays open, and still folds for this visit, where storage is unavailable', async () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('Storage is blocked');
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('Storage is blocked');
		});
		await setup();
		const open = navWidth();

		await page.getByRole('button', { name: 'Collapse' }).click();

		expect(navWidth()).toBeLessThan(open / 2);
	});

	it('swaps the Practice name for a divider and keeps the account as its avatar', async () => {
		localStorage.setItem(KEY, '1');
		await setup();

		await expect.element(page.getByRole('button', { name: 'Finger Lakes Birth Support' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Your account, Mark Goho' }).first()).toBeVisible();
	});

	it('leaves the phone bar as it was', async () => {
		localStorage.setItem(KEY, '1');
		await setup({ viewport: NARROW });

		await expect.element(page.getByRole('button', { name: 'More' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Overview' }).last()).toBeVisible();
	});
});

const searchDrawn = () => page.getByRole('searchbox', { name: 'Find a Client' }).elements().filter((box) => box.checkVisibility());

describe('StaffShell, the search for a Client', () => {
	it.each([
		{ where: 'left nav', viewport: WIDE, holder: '.side' },
		{ where: 'top of a phone', viewport: NARROW, holder: '.find-top' }
	])('stands once, in the $where', async ({ viewport, holder }) => {
		await setup({ viewport, hasFind: true });

		expect(searchDrawn()).toHaveLength(1);
		expect(searchDrawn()[0]!.closest(holder)).not.toBeNull();
	});

	it('is an icon in the folded nav, which opens the nav at the field', async () => {
		await setup({ hasFind: true });
		await page.getByRole('button', { name: 'Collapse' }).click();
		expect(searchDrawn()).toHaveLength(0);

		await page.getByRole('button', { name: 'Find a Client' }).click();

		await expect.element(page.getByRole('button', { name: 'Collapse' })).toBeVisible();
		await vi.waitFor(() => expect(searchDrawn()[0]).toBe(document.activeElement));
	});
});
