import type { ComponentProps } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { historyEntries } from '#lib/historyEntries.js';
import ActivityDays from './ActivityDays.svelte';

const zone = 'America/New_York';
const event = (at: string, title: string) => ({ at, icon: 'receipt' as const, title, who: 'Maya Torres' });

function properties(events: ReturnType<typeof event>[], more: Partial<ComponentProps<typeof ActivityDays>['more']> = {}): ComponentProps<typeof ActivityDays> {
	return { entries: historyEntries(events, zone), timeZone: zone, more: { hasMore: false, isLoading: false, error: '', onLoadMore: () => {}, ...more } };
}

const paid = event('2024-11-19T14:31:00Z', 'Invoice paid');
const raised = event('2024-11-19T14:30:00Z', 'Invoice raised');

describe('ActivityDays.svelte', () => {
	it('says each day once, as a level-3 heading, over that day’s entries', async () => {
		const now = new Date().toISOString();
		await render(ActivityDays, { props: properties([event(now, 'Contract sent'), event(now, 'Contract drafted'), paid]) });

		await expect.element(page.getByRole('heading', { level: 3, name: 'Today' })).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 3, name: 'Nov 19, 2024' })).toBeVisible();
		expect(page.getByRole('heading', { level: 3 }).elements()).toHaveLength(2);
		expect(page.getByRole('listitem').elements()).toHaveLength(3);
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('asks for the next page, then puts focus on its first entry', async () => {
		let asked = 0;
		const onLoadMore = () => asked++;
		const view = await render(ActivityDays, { props: properties([paid], { hasMore: true, onLoadMore }) });

		await page.getByRole('button', { name: 'Load more' }).click();
		expect(asked).toBe(1);
		await view.rerender(properties([paid, raised], { onLoadMore }));

		await expect.poll(() => document.activeElement?.textContent).toContain('Invoice raised');
	});

	it('names a failed page over "Try again", and leaves focus alone when a later one lands', async () => {
		const view = await render(ActivityDays, { props: properties([paid], { hasMore: true }) });
		await page.getByRole('button', { name: 'Load more' }).click();

		await view.rerender(properties([paid], { hasMore: true, error: "We couldn't load more activity." }));
		await expect.element(page.getByText("We couldn't load more activity.")).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();

		await view.rerender(properties([paid, raised]));
		await expect.element(page.getByText('Invoice raised')).toBeVisible();
		expect(document.activeElement?.tagName).not.toBe('LI');
	});
});
