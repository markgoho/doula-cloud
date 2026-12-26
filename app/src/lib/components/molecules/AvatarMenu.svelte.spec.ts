import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { SignOutOutcome } from '#lib/signOut.js';
import AvatarMenu from './AvatarMenu.svelte';

interface SetupOptions {
	firstName?: string;
	lastName?: string;
	// Booleans rather than optional values: passing `email: undefined` would
	// take the default instead of taking the email away, which is exactly
	// how the portal case first tested nothing.
	hasEmail?: boolean;
	hasAccountScreen?: boolean;
	outcome?: SignOutOutcome;
	pages?: { label: string; href: string }[];
	helpHref?: string;
	onOpenFeedback?: () => void;
	isInline?: boolean;
}

async function setup({
	firstName = 'Mark',
	lastName = 'Goho',
	hasEmail = true,
	hasAccountScreen = true,
	outcome = { ok: true },
	pages,
	helpHref,
	onOpenFeedback,
	isInline = false
}: SetupOptions = {}) {
	const email = hasEmail ? 'mark@example.test' : undefined;
	const accountHref = hasAccountScreen ? '/account' : undefined;
	const signOut = vi.fn<() => Promise<SignOutOutcome>>().mockResolvedValue(outcome);
	await render(AvatarMenu, { firstName, lastName, email, pages, accountHref, helpHref, onOpenFeedback, signOut, inline: isInline });
	const name = [firstName, lastName].filter(Boolean).join(' ');
	return { signOut, trigger: page.getByRole('button', { name: `Your account, ${name}` }) };
}

describe('AvatarMenu', () => {
	it('names the person on the trigger, so the avatar never has to', async () => {
		const { trigger } = await setup();

		await expect.element(trigger).toBeVisible();
	});

	it('shows who is signed in, and which account that is', async () => {
		const { trigger } = await setup();

		await trigger.click();

		// `.first()` because the trigger carries the same name as real, if
		// visually hidden, DOM text -- which is the point of it.
		await expect.element(page.getByText('Mark Goho').first()).toBeVisible();
		await expect.element(page.getByText('mark@example.test')).toBeVisible();
	});

	/*
	 * The drawing showed identity and Sign out alone. /account is the one
	 * screen where a Doula corrects her own work state (#437), and with the
	 * temporary header of links gone this menu is the only chrome that
	 * reaches it -- the drawing's own principle, the person and never the
	 * Practice, applied rather than departed from.
	 */
	it('reaches the account screen', async () => {
		const { trigger } = await setup();

		await trigger.click();

		await expect.element(page.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/account');
	});

	it('offers no feedback row unless the shell passes one', async () => {
		const { trigger } = await setup();

		await trigger.click();

		await expect.element(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Tell us what you think' })).not.toBeInTheDocument();
	});

	it('puts "Tell us what you think" between Account and Sign out, and shuts the menu as it asks the shell to open feedback', async () => {
		const onOpenFeedback = vi.fn();
		const { trigger } = await setup({ onOpenFeedback });

		await trigger.click();
		const rows = [...document.querySelectorAll('[popover] a, [popover] button')].map((row) => row.textContent.trim());
		expect(rows).toEqual(['Account', 'Tell us what you think', 'Sign out']);
		await page.getByRole('button', { name: 'Tell us what you think' }).click();

		expect(onOpenFeedback).toHaveBeenCalledOnce();
		expect(document.querySelector('[popover]:popover-open')).toBeNull();
		await expect.element(trigger).toHaveFocus();
	});

	it('offers no Help unless the shell passes one', async () => {
		const { trigger } = await setup({ onOpenFeedback: vi.fn() });

		await trigger.click();

		await expect.element(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: /Help/ })).not.toBeInTheDocument();
	});

	it.each([{ isInline: false }, { isInline: true }])(
		'puts Help between Account and "Tell us what you think", in a new tab that is told nothing (inline: $isInline)',
		async ({ isInline }) => {
			const { trigger } = await setup({ helpHref: 'https://doula.cloud/help/work-alone', onOpenFeedback: vi.fn(), isInline });
			if (!isInline) await trigger.click();

			const help = page.getByRole('link', { name: 'Help (opens in new tab)' });
			await expect.element(help).toBeVisible();
			await expect.element(help).toHaveAttribute('href', 'https://doula.cloud/help/work-alone');
			await expect.element(help).toHaveAttribute('target', '_blank');
			await expect.element(help).toHaveAttribute('rel', 'noopener noreferrer');
			const rows = [...document.querySelectorAll('a, [popover] button, .rows button')].map((row) => row.textContent.trim());
			expect(rows).toEqual(['Account', 'Help (opens in new tab)', 'Tell us what you think', 'Sign out']);
		}
	);

	it.each([{ isInline: false }, { isInline: true }])(
		'puts the person’s own pages first, where there are several (inline: $isInline)',
		async ({ isInline }) => {
			const pages = [
				{ label: 'Passkeys', href: '/passkeys' },
				{ label: 'Claude connector', href: '/connector' }
			];
			const { trigger } = await setup({ hasAccountScreen: false, pages, isInline });
			if (!isInline) await trigger.click();

			await expect.element(page.getByRole('link', { name: 'Passkeys' })).toHaveAttribute('href', '/passkeys');
			const rows = [...document.querySelectorAll('a, [popover] button, .rows button')].map((row) => row.textContent.trim());
			expect(rows).toEqual(['Passkeys', 'Claude connector', 'Sign out']);
		}
	);

	it('shuts the menu as Help opens', async () => {
		const { trigger } = await setup({ helpHref: 'https://doula.cloud/help/work-alone' });
		await trigger.click();
		const help = page.getByRole('link', { name: /Help/ });
		help.element().addEventListener('click', (event) => event.preventDefault());

		await help.click();

		expect(document.querySelector('[popover]:popover-open')).toBeNull();
	});

	it('signs the person out', async () => {
		const { trigger, signOut } = await setup();

		await trigger.click();
		await page.getByRole('button', { name: 'Sign out' }).click();

		expect(signOut).toHaveBeenCalled();
	});

	/*
	 * The Client portal has no per-person screen to link to, and does not
	 * ask a Client to check the address she signed in with.
	 */
	it('drops the email and the account link where there are none', async () => {
		const { trigger } = await setup({ hasEmail: false, hasAccountScreen: false });

		await trigger.click();

		await expect.element(page.getByText('mark@example.test')).not.toBeInTheDocument();
		await expect.element(page.getByRole('link', { name: 'Account' })).not.toBeInTheDocument();
	});

	/*
	 * For one paint there is nobody to name. Holding the same 44px keeps the
	 * bar's inline end still rather than having the avatar shove the row
	 * when the session lands.
	 */
	it('holds its space and offers no control before the session lands', async () => {
		await setup({ firstName: '', lastName: '' });

		await expect.element(page.getByRole('button')).not.toBeInTheDocument();
	});

	it('lays the person and the acts out as rows when inline, with no trigger', async () => {
		const onOpenFeedback = vi.fn();
		const { signOut } = await setup({ isInline: true, onOpenFeedback });

		await expect.element(page.getByRole('button', { name: /^Your account/ })).not.toBeInTheDocument();
		await expect.element(page.getByText('Mark Goho')).toBeVisible();
		await expect.element(page.getByText('mark@example.test')).toBeVisible();
		await page.getByRole('button', { name: 'Sign out' }).click();
		expect(signOut).toHaveBeenCalledOnce();
		await page.getByRole('button', { name: 'Tell us what you think' }).click();
		expect(onOpenFeedback).toHaveBeenCalledOnce();
		await expect.element(page.getByRole('link', { name: 'Account' })).toHaveAttribute('href', '/account');
	});

	it('lets an address that stands for the name wrap before its @ and before each dot after it (#3586)', async () => {
		const { container } = await render(AvatarMenu, {
			firstName: 'mark.goho@riverside.example.test',
			signOut: vi.fn(),
			inline: true,
			hasAvatar: false
		});

		const name = container.querySelector(':scope .who-name')!;
		expect(name.getHTML().replaceAll(/<!--.*?-->/g, '').trim()).toBe('mark.goho<wbr>@riverside<wbr>.example<wbr>.test');
		expect(container.querySelector(':scope svg, :scope img')).toBeNull();
	});

	it('draws a person with no address or Account screen inline as a name and Sign out', async () => {
		await setup({ isInline: true, lastName: '', hasEmail: false, hasAccountScreen: false });

		await expect.element(page.getByText('Mark', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Account' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
	});

	// The Client portal knows a Client by the one name she goes by, so it
	// passes no last name (#1537): the name is that one word, with no
	// stray space after it.
	it('names a person who has only a first name', async () => {
		const signOut = vi.fn<() => Promise<SignOutOutcome>>().mockResolvedValue({ ok: true });
		await render(AvatarMenu, { firstName: 'Renata', signOut });

		await expect.element(page.getByRole('button', { name: 'Your account, Renata' })).toBeVisible();
	});
});
