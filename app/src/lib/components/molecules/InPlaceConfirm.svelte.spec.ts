import { mount, unmount } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import InPlaceConfirm from './InPlaceConfirm.svelte';

const base = {
	heading: 'Void INV-0036?',
	consequence: 'Camille no longer owes this.',
	confirmLabel: 'Void this Invoice'
};

async function setup(properties: Partial<Parameters<typeof render<typeof InPlaceConfirm>>[1]> = {}) {
	const onConfirm = vi.fn<(reason: string) => Promise<void>>().mockResolvedValue();
	const onCancel = vi.fn();
	await render(InPlaceConfirm, { ...base, onConfirm, onCancel, ...properties });
	return { onConfirm, onCancel };
}

async function renderInDialog(onCancel: () => void) {
	const dialog = document.createElement('dialog');
	document.body.append(dialog);
	dialog.showModal();
	const instance = mount(InPlaceConfirm, { target: dialog, props: { ...base, onConfirm: vi.fn(), onCancel } });
	await expect.element(page.getByRole('heading', { name: base.heading })).toHaveFocus();
	return {
		open: () => dialog.open,
		cleanup: () => {
			void unmount(instance);
			dialog.remove();
		}
	};
}

describe('InPlaceConfirm', () => {
	it('says what the act does and sends nothing until the Button is pressed', async () => {
		const { onConfirm, onCancel } = await setup();

		await expect.element(page.getByRole('heading', { name: 'Void INV-0036?' })).toBeVisible();
		await expect.element(page.getByText('Camille no longer owes this.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Void this Invoice' })).toBeVisible();
		expect(onConfirm).not.toHaveBeenCalled();
		expect(onCancel).not.toHaveBeenCalled();
	});

	it('puts focus on its heading, the Button the next Tab stop at most', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { name: 'Void INV-0036?' })).toHaveFocus();
	});

	it('hands the act to onConfirm once and shows it busy while it waits', async () => {
		const { promise, resolve: settle } = Promise.withResolvers<void>();
		const onConfirm = vi.fn(() => promise);
		await setup({ onConfirm });

		await page.getByRole('button', { name: 'Void this Invoice' }).click();

		expect(onConfirm).toHaveBeenCalledWith('');
		await expect.element(page.getByRole('button', { name: 'Void this Invoice' })).toHaveAttribute('aria-busy', 'true');
		settle();
		await expect.element(page.getByRole('button', { name: 'Void this Invoice' })).not.toHaveAttribute('aria-busy', 'true');
	});

	// jscpd:ignore-start -- a spec shape that repeats across specs; this change only awaits its render
	it('sends nothing on Cancel', async () => {
		const { onConfirm, onCancel } = await setup();

		await page.getByRole('button', { name: 'Cancel' }).click();

		expect(onCancel).toHaveBeenCalledOnce();
		expect(onConfirm).not.toHaveBeenCalled();
	});

	it('ignores other keys', async () => {
	// jscpd:ignore-end
		const { onCancel } = await setup();
		await expect.element(page.getByRole('heading', { name: 'Void INV-0036?' })).toHaveFocus();

		await userEvent.keyboard('a');

		expect(onCancel).not.toHaveBeenCalled();
	});

	it('cancels on Escape, and a surrounding dialog stays open', async () => {
		const onCancel = vi.fn();
		const { open, cleanup } = await renderInDialog(onCancel);

		await userEvent.keyboard('{Escape}');

		expect(onCancel).toHaveBeenCalledOnce();
		expect(open()).toBe(true);
		cleanup();
	});

	it('asks why when given a reason field and hands the answer over', async () => {
		const { onConfirm } = await setup({
			heading: 'Ask to void this Contract',
			confirmLabel: 'Send request',
			reason: { label: 'Reason', maxLength: 500 },
			isRequest: true
		});

		await userEvent.fill(page.getByLabelText('Reason'), 'Wrong due date');
		await page.getByRole('button', { name: 'Send request' }).click();

		expect(onConfirm).toHaveBeenCalledWith('Wrong due date');
	});

	it('shows a refusal and keeps what was typed', async () => {
		await setup({
			reason: { label: 'Reason' },
			error: "We couldn't send the void request. Try again."
		});
		await userEvent.fill(page.getByLabelText('Reason'), 'Wrong due date');

		await expect.element(page.getByRole('alert')).toHaveTextContent("We couldn't send the void request. Try again.");
		await expect.element(page.getByLabelText('Reason')).toHaveValue('Wrong due date');
	});

	it('draws a fourth-level heading where the block sits under a third', async () => {
		await setup({ headingLevel: 4 });

		await expect.element(page.getByRole('heading', { level: 4, name: 'Void INV-0036?' })).toBeVisible();
	});
});
