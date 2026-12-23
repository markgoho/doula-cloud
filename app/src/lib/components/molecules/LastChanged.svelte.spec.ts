import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expect, it } from 'vitest';
import LastChanged from './LastChanged.svelte';

it('says who and when, and links to every change', async () => {
	await render(LastChanged, {
		by: 'Dee Whitlock',
		at: '2026-01-05T15:00:00Z',
		timeZone: 'America/New_York',
		href: '/practices/practice-1/activity'
	});

	await expect.element(page.getByText('Last changed by Dee Whitlock,')).toBeVisible();
	await expect.element(page.getByRole('time')).toHaveAttribute('datetime', '2026-01-05T15:00:00Z');
	await expect
		.element(page.getByRole('link', { name: 'See every change' }))
		.toHaveAttribute('href', '/practices/practice-1/activity');
});
