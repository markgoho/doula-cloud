import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import '#lib/styles/tokens.css';
import ConfirmDialog from './ConfirmDialog.svelte';

interface SetupOptions {
	onConfirm?: () => void | Promise<void>;
	onCancel?: () => void;
	error?: string;
}

async function setup({ onConfirm = vi.fn(), onCancel, error }: SetupOptions = {}) {
	await render(ConfirmDialog, {
		open: true,
		title: 'Remove from Practice',
		consequence: 'This cannot be undone.',
		confirmLabel: 'Remove from Practice',
		onConfirm,
		onCancel,
		error
	});
	return { onConfirm };
}

describe('ConfirmDialog', () => {
	it('states the title, the consequence and the named action', async () => {
		await setup();

		await expect
			.element(page.getByRole('heading', { name: 'Remove from Practice' }))
			.toBeVisible();
		await expect.element(page.getByText('This cannot be undone.')).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Remove from Practice' }))
			.toBeVisible();
	});

	it.each([
		[320, 568],
		[1440, 700]
	])('never scrolls, with the longest consequence the app has and an error, at %ipx', async (width, height) => {
		await page.viewport(width, height);
		await render(ConfirmDialog, {
			open: true,
			title: 'Delete your account',
			consequence:
				'Your account, and your membership of every Practice you work at, are deleted immediately. You cannot sign in again. Everything you did stays with those Practices, and DoulaCloud keeps its own record that this account existed.',
			confirmLabel: 'Delete your account',
			error: 'We could not delete your account. Check your connection and try again.',
			onConfirm: vi.fn()
		});
		await expect.element(page.getByRole('dialog')).toBeVisible();

		const dialog = page.getByRole('dialog').element();
		const frame = dialog.getBoundingClientRect();

		expect(dialog.scrollHeight).toBeLessThanOrEqual(dialog.clientHeight);
		expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
		expect(frame.height).toBeLessThanOrEqual(height);
		expect(frame.left).toBeGreaterThanOrEqual(0);
		expect(frame.right).toBeLessThanOrEqual(width);
	});

	it.each([
		{ held: 2, drawn: ['Client 1', 'Client 2'], rest: undefined },
		{ held: 5, drawn: ['Client 1'], rest: 'And 4 more' }
	])('draws what fits of $held links with the error, in the place of the consequence', async ({ held, drawn, rest }) => {
		await render(ConfirmDialog, {
			open: true,
			title: 'Remove from Practice',
			consequence: 'This cannot be undone.',
			confirmLabel: 'Remove from Practice',
			error: 'Withdraw the open Offers first.',
			errorLinks: Array.from({ length: held }, (_, index) => ({ href: `/offer-${index + 1}`, label: `Client ${index + 1}` })),
			onConfirm: vi.fn()
		});

		const alert = page.getByRole('alert');
		await expect.element(alert.getByText('Withdraw the open Offers first.')).toBeVisible();
		expect(alert.getByRole('link').elements().map((link) => link.textContent)).toEqual(drawn);
		expect(alert.getByText(/^And /).query()?.textContent).toBe(rest);
		await expect.element(page.getByText('This cannot be undone.')).not.toBeInTheDocument();
	});

	it.each([
		[320, 568],
		[1440, 700]
	])('never scrolls with two links and the longest names, at %ipx', async (width, height) => {
		await page.viewport(width, height);
		await render(ConfirmDialog, {
			open: true,
			title: 'Remove from this Practice',
			consequence: 'This cannot be undone.',
			confirmLabel: 'Remove from this Practice',
			error: 'Withdraw the open Offers before you remove this Staff member.',
			errorLinks: [
				{ href: '/offer-1', label: 'Persephone Adeyemi-Wollstonecraft-Featherstonehaugh, Postpartum' },
				{ href: '/offer-2', label: 'Wilhelmina Featherstonehaugh-Ravenscroft, Postpartum' }
			],
			onConfirm: vi.fn()
		});
		await expect.element(page.getByRole('link').last()).toBeVisible();

		const dialog = page.getByRole('dialog').element();
		const frame = dialog.getBoundingClientRect();

		expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
		expect(frame.top).toBeGreaterThanOrEqual(0);
		expect(frame.bottom).toBeLessThanOrEqual(height);
	});

	it('draws a field it is given, and still opens on the heading', async () => {
		await render(ConfirmDialog, {
			open: true,
			title: 'Remove from Practice',
			consequence: 'This cannot be undone.',
			confirmLabel: 'Remove from Practice',
			onConfirm: vi.fn(),
			children: createRawSnippet(() => ({ render: () => '<input aria-label="Reason" />' }))
		});

		await expect.element(page.getByLabelText('Reason')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Remove from Practice' })).toHaveFocus();
	});

	it('never uses a generic confirm label', async () => {
		await setup();

		await expect.element(page.getByRole('button', { name: 'OK' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
	});

	it('confirms the action, awaiting onConfirm before closing', async () => {
		const resolveConfirm = Promise.withResolvers<void>();
		const onConfirm = vi.fn(() => resolveConfirm.promise);
		await setup({ onConfirm });

		const confirmButton = page.getByRole('button', { name: 'Remove from Practice' });
		await confirmButton.click();

		expect(onConfirm).toHaveBeenCalled();
		// Still open and busy while the promise is in flight.
		await expect.element(page.getByRole('dialog')).toBeVisible();
		await expect.element(confirmButton).toHaveAttribute('aria-busy', 'true');

		resolveConfirm.resolve();

		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('cancels without calling onConfirm', async () => {
		const onCancel = vi.fn();
		const { onConfirm } = await setup({ onCancel });

		await page.getByRole('button', { name: 'Cancel' }).click();

		expect(onConfirm).not.toHaveBeenCalled();
		expect(onCancel).toHaveBeenCalled();
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('leaves the dialog open when onConfirm rejects', async () => {
		const onConfirm = vi.fn().mockRejectedValue(new Error('boom'));
		await setup({ onConfirm });

		await page.getByRole('button', { name: 'Remove from Practice' }).click();

		expect(onConfirm).toHaveBeenCalled();
		await expect.element(page.getByRole('dialog')).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Remove from Practice' }))
			.toHaveAttribute('aria-busy', 'false');
	});

	// #804: the caller used to render this Notice itself, as a sibling of
	// ConfirmDialog in the page -- outside the native <dialog>'s top layer,
	// so it sat behind the still-open dialog's own ::backdrop. Scoping the
	// query to the dialog element itself is the assertion the old
	// convention could never satisfy: that markup had no error inside
	// ConfirmDialog to find, on a component with no `error` prop at all.
	it('renders a caller-supplied error inside the dialog, not behind its backdrop', async () => {
		await setup({ error: 'Failed to remove membership' });

		const dialog = page.getByRole('dialog');
		await expect.element(dialog).toBeVisible();
		await expect.element(dialog.getByText('Failed to remove membership')).toBeVisible();
	});

	it('renders nothing extra when there is no error', async () => {
		await setup();

		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
	});
});
