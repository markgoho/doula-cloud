import '#lib/styles/app.css';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import BlockLink from './BlockLink.svelte';

interface SetupOptions {
	variant?: 'primary' | 'secondary';
}

async function setup({ variant }: SetupOptions = {}) {
	const onClick = vi.fn((event: MouseEvent) => event.preventDefault());
	await render(BlockLink, {
		href: '/login',
		label: 'Staff sign in',
		description: 'For doulas and practice owners.',
		variant,
		onClick
	});
	return { link: page.getByRole('link'), onClick };
}

describe('BlockLink', () => {
	it.each(['primary', 'secondary'] as const)(
		'is one %s link named for the door alone, with its line as the description',
		async (variant) => {
			const { link } = await setup({ variant });

			await expect.element(link).toBeVisible();
			await expect.element(link).toHaveAccessibleName('Staff sign in');
			await expect.element(link).toHaveAccessibleDescription('For doulas and practice owners.');
			await expect.element(link).toHaveAttribute('href', '/login');
			expect(page.getByRole('link').all()).toHaveLength(1);
		}
	);

	// The whole door is the target, not only its name: the name and the
	// line both sit inside the one anchor's box.
	it('takes the whole door as its target, and never less than 44px tall', async () => {
		const { link } = await setup();
		const anchor = link.element();
		const box = anchor.getBoundingClientRect();
		const line = page.getByText('For doulas and practice owners.').element().getBoundingClientRect();

		expect(anchor.contains(page.getByText('For doulas and practice owners.').element())).toBe(true);
		expect(line.bottom).toBeLessThanOrEqual(box.bottom);
		expect(box.height).toBeGreaterThanOrEqual(44);
	});

	it.each(['primary', 'secondary'] as const)('shows a focus ring on the %s door from the keyboard', async (variant) => {
		const { link } = await setup({ variant });

		// `focusVisible: true` is the browser's own "as if from the keyboard"
		// flag; a Tab from the test runner does not reach into its frame.
		link.element().focus({ focusVisible: true });

		await expect.element(link).toHaveFocus();
		expect(link.element().matches(':focus-visible')).toBe(true);
		const style = getComputedStyle(link.element());
		expect(style.outlineStyle).toBe('solid');
		expect(style.outlineWidth).toBe('2px');
	});

	it.each(['primary', 'secondary'] as const)('draws the arrow on a %s door', async (variant) => {
		const { link } = await setup({ variant });
		// querySelector, case 2 of svelte-tests.md: the arrow is decorative,
		// aria-hidden, and has no role or name for an accessible query.
		expect(link.element().querySelector('svg')).not.toBeNull();
	});

	it('reports a press to its caller', async () => {
		const { link, onClick } = await setup();

		await link.click();

		expect(onClick).toHaveBeenCalledOnce();
	});

	it('draws a badge beside the name and reads it with the line, never as part of the name', async () => {
		await render(BlockLink, {
			href: '/care',
			label: 'Hilltop Doulas',
			description: 'Birth care, due Mar 4, 2027',
			variant: 'row',
			badge: 'Last opened'
		});
		const link = page.getByRole('link');

		await expect.element(link).toHaveAccessibleName('Hilltop Doulas');
		await expect.element(link).toHaveAccessibleDescription('Last opened Birth care, due Mar 4, 2027');
	});
});
