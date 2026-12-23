import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { DECLINE_REASON_MAX } from '#lib/offer.js';
import DeclineOfferDialog from './DeclineOfferDialog.svelte';

interface SetupOptions {
	practiceName?: string;
	error?: string;
	onConfirm?: (reason: string | undefined) => void | Promise<void>;
}

async function setup({ practiceName, error, onConfirm = vi.fn() }: SetupOptions = {}) {
	await render(DeclineOfferDialog, { open: true, practiceName, error, onConfirm });
	return { onConfirm };
}

const reason = () => page.getByLabelText('Reason (optional)');
const decline = () => page.getByRole('button', { name: 'Decline offer' });

describe('DeclineOfferDialog', () => {
	it('declines on one press, with no reason asked for first', async () => {
		const { onConfirm } = await setup();

		await expect.element(page.getByRole('heading', { name: 'Decline this offer?' })).toHaveFocus();
		await decline().click();

		expect(onConfirm).toHaveBeenCalledWith(undefined);
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('says who can send a new offer, and who sees the reason', async () => {
		await setup({ practiceName: 'Rooted Birth Collective' });

		await expect
			.element(page.getByText("You can't undo this. Rooted Birth Collective can send you a new offer later."))
			.toBeVisible();
		await expect.element(page.getByText('Seen by Owners and Admins only')).toBeVisible();
	});

	it('names no Practice where the reader is not told which one it is', async () => {
		await setup();

		await expect.element(page.getByRole('status')).toHaveTextContent(/You can't undo this\.$/);
	});

	it('hands over the reason, trimmed', async () => {
		const { onConfirm } = await setup();

		await reason().fill('  I am away that week ');
		await decline().click();

		expect(onConfirm).toHaveBeenCalledWith('I am away that week');
	});

	it('refuses a reason over the limit and keeps what was typed', async () => {
		const { onConfirm } = await setup();
		const typed = 'a'.repeat(DECLINE_REASON_MAX + 1);

		await reason().fill(typed);
		await decline().click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('Use 500 characters or fewer for the reason');
		await expect.element(reason()).toHaveValue(typed);
		expect(onConfirm).not.toHaveBeenCalled();
	});

	describe.each([
		[320, 568],
		[1440, 700]
	])('at %ipx', (width, height) => {
		it.each([
			['a refused reason', 'on call '.repeat(80), 'Rooted Birth Collective of the Finger Lakes', undefined],
			['a failed decline', 'on call '.repeat(60), undefined, 'We could not reach the service. Check your connection and try again.']
		])('fits without scrolling, with %s', async (_case, typed, practiceName, error) => {
			await page.viewport(width, height);
			await setup({ practiceName, error, onConfirm: vi.fn().mockRejectedValue(new Error('refused')) });
			await reason().fill(typed);
			await decline().click();
			await expect.element(page.getByRole('alert')).toBeVisible();

			// jscpd:ignore-start -- the no-scroll measurement ConfirmDialog's own spec makes, with this dialog's field in it
			const dialog = page.getByRole('dialog').element();
			const frame = dialog.getBoundingClientRect();
			expect(dialog.scrollHeight).toBeLessThanOrEqual(dialog.clientHeight);
			expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
			expect(frame.top).toBeGreaterThanOrEqual(0);
			expect(frame.height).toBeLessThanOrEqual(height);
			expect(frame.right).toBeLessThanOrEqual(width);
			// jscpd:ignore-end
		});
	});
});
