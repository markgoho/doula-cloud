import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import InvoiceTimeline from './InvoiceTimeline.svelte';
import type { InvoiceStep } from '#lib/invoiceSteps.js';

const steps: InvoiceStep[] = [
	{ key: 'sent', day: '2026-11-01', dayWords: 'Nov 1', label: 'Sent', icon: 'paper-plane-tilt', state: 'done' },
	{ key: 'now', day: '2026-11-10', dayWords: 'Today', label: 'Remind now', icon: 'plus', state: 'off', isRemindNow: true },
	{ key: 'before', day: '2026-11-28', dayWords: 'Nov 28', label: 'Reminder', icon: 'envelope-simple', state: 'next', timing: 'before' },
	{ key: 'due', day: '2026-12-01', dayWords: 'Dec 1', label: 'Due', icon: 'calendar-blank', state: 'next' },
	{ key: 'after', day: '2026-12-04', dayWords: 'Dec 4', label: 'Email a reminder, if unpaid', icon: 'envelope-simple', state: 'off', timing: 'after' }
];

async function setup(options: { onTurn?: () => Promise<boolean>; isBusy?: boolean } = {}) {
	const onTurn = vi.fn(options.onTurn ?? (() => Promise.resolve(true)));
	const onRemindNow = vi.fn();
	await render(InvoiceTimeline, { label: 'INV-0001, day by day', steps, today: '2026-11-10', onTurn, onRemindNow, isBusy: options.isBusy });
	return { onTurn, onRemindNow };
}

const before = page.getByRole('checkbox', { name: 'Email a reminder Nov 28', exact: true });
const after = page.getByRole('checkbox', { name: 'Email a reminder Dec 4, if unpaid', exact: true });

describe('InvoiceTimeline.svelte', () => {
	it('lists the days in order, solid up to today', async () => {
		await setup();

		await expect.element(page.getByRole('list', { name: 'INV-0001, day by day' })).toBeVisible();
		expect(page.getByRole('listitem').elements().map((item) => [item.textContent.trim(), item.classList.contains('reached')])).toEqual([
			['Nov 1 Sent', true],
			['Today Remind now', false],
			['Nov 28 Reminder', false],
			['Dec 1 Due', false],
			['Dec 4 Email a reminder, if unpaid', false]
		]);
	});

	it('turns a reminder on and off with a check box', async () => {
		const { onTurn } = await setup();
		await expect.element(before).toBeChecked();
		await expect.element(after).not.toBeChecked();

		await after.click();
		await before.click();

		expect(onTurn.mock.calls).toEqual([
			['after', true],
			['before', false]
		]);
	});

	it('puts the check box back where the change was not saved', async () => {
		await setup({ onTurn: () => Promise.resolve(false) });

		await after.click();

		await expect.element(after).not.toBeChecked();
	});

	it('sends one now', async () => {
		const { onRemindNow } = await setup();
		await page.getByRole('button', { name: 'Email a reminder now' }).click();
		expect(onRemindNow).toHaveBeenCalledOnce();
	});

	it('takes no press while busy', async () => {
		await setup({ isBusy: true });

		await expect.element(page.getByRole('button', { name: 'Email a reminder now' })).toBeDisabled();
		await expect.element(before).toBeDisabled();
	});
});
