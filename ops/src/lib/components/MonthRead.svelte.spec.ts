import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import type { Outcome } from '../act.ts';
import MonthRead from './MonthRead.svelte';

type Read = { month: string; months: string[] };

const months = ['2026-10', '2026-09', '2026-08'];
const answer = (month: string): Outcome<Read> => ({ kind: 'ok', value: { month, months } });

function setup(month: string | undefined, read: (month: string | undefined) => Promise<Outcome<Read>>) {
	const onmonth = vi.fn<(month: string) => void>();
	const children = createRawSnippet((value: () => Read) => ({ render: () => `<p>Read ${value().month}</p>` }));
	const screen = render(MonthRead<Read>, { title: 'Unit cost', address: '/costs', month, read, onmonth, onsignedout: vi.fn(), children });
	return { onmonth, screen };
}

describe('MonthRead', () => {
	it('names the month between a link to the month either side', async () => {
		const { onmonth, screen } = setup('2026-09', async () => answer('2026-09'));
		await screen;

		await expect.element(page.getByRole('heading', { level: 1, name: 'Unit cost' })).toBeVisible();
		await expect.element(page.getByText('September 2026')).toBeVisible();
		const before = page.getByRole('link', { name: 'Month before' });
		await expect.element(before).toHaveAttribute('href', '/costs?month=2026-08');
		await expect.element(page.getByRole('link', { name: 'Month after' })).toHaveAttribute('href', '/costs?month=2026-10');

		await before.click();
		expect(onmonth).toHaveBeenLastCalledWith('2026-08');
		await page.getByRole('link', { name: 'Month after' }).click();
		expect(onmonth).toHaveBeenLastCalledWith('2026-10');
	});

	it.each([
		['2026-10', 'Month after'],
		['2026-08', 'Month before']
	])('goes nowhere past the end of the months, at %s', async (month, name) => {
		const { onmonth, screen } = setup(month, async () => answer(month));
		await screen;

		const arrow = page.getByRole('link', { name });
		await expect.element(arrow).toHaveAttribute('aria-disabled', 'true');
		await arrow.click({ force: true });
		expect(onmonth).not.toHaveBeenCalled();
	});

	it('keeps the month on screen until the next answers, and ignores a slow answer for one passed by', async () => {
		const slow = Promise.withResolvers<Outcome<Read>>();
		const { screen } = setup('2026-10', async (month) => (month === '2026-09' ? slow.promise : answer(month!)));
		const { rerender } = await screen;
		await expect.element(page.getByText('October 2026')).toBeVisible();

		await rerender({ month: '2026-09' });
		await expect.element(page.getByText('October 2026')).toBeVisible();
		await rerender({ month: '2026-08' });
		await expect.element(page.getByText('August 2026')).toBeVisible();
		slow.resolve(answer('2026-09'));
		await slow.promise;

		await expect.element(page.getByText('August 2026')).toBeVisible();
	});
});
