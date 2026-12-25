import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { gotoWithArrival } from '#lib/outcome.js';
import { beforeNavigate, goto } from '#testing/routePage.js';
import ArrivalNotice from './ArrivalNotice.svelte';

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

describe('ArrivalNotice.svelte (#1785)', () => {
	it('shows and focuses the message on arrival, and drops it when the page is left', async () => {
		goto.mockImplementation(async () => {
			await render(ArrivalNotice);
		});

		await gotoWithArrival('/practices/practice-1', 'Two-factor authentication is on.');

		await expect.element(page.getByRole('status')).toHaveFocus();
		await expect.element(page.getByRole('status')).toHaveTextContent('Two-factor authentication is on.');
		const [leave] = beforeNavigate.mock.lastCall as [() => void];
		leave();
		await expect.element(page.getByRole('status')).not.toBeInTheDocument();
	});

	it('draws nothing on an ordinary visit', async () => {
		await render(ArrivalNotice);

		expect(page.getByRole('status').elements()).toHaveLength(0);
	});
});
