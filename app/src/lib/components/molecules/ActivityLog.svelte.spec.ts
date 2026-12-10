import type { ComponentProps } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ActivityLog from './ActivityLog.svelte';

type Lines = ComponentProps<typeof ActivityLog>['lines'];

function setup(lines: Lines) {
	return render(ActivityLog, { props: { lines, timeZone: 'America/New_York' } });
}

const line = (at: string, text: string, who = 'Maya Torres'): Lines[number] => ({
	at,
	icon: 'receipt',
	text,
	who
});

describe('ActivityLog.svelte', () => {
	it('says each day once, as a level-3 heading, with that day’s lines in a list under it', async () => {
		const now = Date.now();
		await setup([
			line(new Date(now).toISOString(), 'Invoice paid'),
			line(new Date(now - 1000).toISOString(), 'Invoice raised'),
			line(new Date(now - 3 * 365 * 86_400_000).toISOString(), 'Contract signed')
		]);

		await expect.element(page.getByRole('heading', { level: 3, name: 'Today' })).toBeVisible();
		expect(page.getByRole('heading', { level: 3 }).elements()).toHaveLength(2);
		expect(page.getByRole('list').elements()).toHaveLength(2);
		expect(page.getByRole('listitem').elements()).toHaveLength(3);
	});

	it('reads the sentence, who and the clock time in the Practice’s zone, the time as a <time>', async () => {
		await setup([line('2024-11-19T14:31:00Z', 'Offer sent to Lena Vasquez', 'Renata Alvarez')]);

		await expect.element(page.getByText('Offer sent to Lena Vasquez')).toBeVisible();
		await expect.element(page.getByText('Renata Alvarez')).toBeVisible();
		const time = page.getByText('9:31am').element();
		expect(time.tagName).toBe('TIME');
		expect(time.getAttribute('datetime')).toBe('2024-11-19T14:31:00Z');
		await expect.element(page.getByRole('heading', { level: 3, name: 'Nov 19, 2024' })).toBeVisible();
	});

	it('draws its icon as decoration', async () => {
		await setup([line('2024-11-19T14:31:00Z', 'Invoice paid')]);

		expect(page.getByRole('img').elements()).toHaveLength(0);
	});
});
