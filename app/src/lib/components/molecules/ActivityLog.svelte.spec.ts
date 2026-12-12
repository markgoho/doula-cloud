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

	it('keeps a date inside a sentence on one line, with or without its year', async () => {
		await setup([line('2024-11-19T14:31:00Z', 'Due date moved to Jan 1, 2027 from Dec 25')]);

		const sentence = page.getByText('Due date moved to').element();
		expect(sentence.textContent).toBe('Due date moved to Jan\u{A0}1,\u{A0}2027 from Dec\u{A0}25');
	});

	it('marks the current kind with aria-current="true" and hands a followed kind to the caller', async () => {
		const picked: string[] = [];
		render(ActivityLog, {
			props: {
				lines: [],
				timeZone: 'America/New_York',
				kinds: {
					current: 'money',
					options: [
						{ kind: '', label: 'Everything', href: '#all' },
						{ kind: 'money', label: 'Money', href: '#money' }
					],
					onPick: (kind: string, event: MouseEvent) => {
						event.preventDefault();
						picked.push(kind);
					}
				}
			}
		});

		const links = page.getByRole('list', { name: 'Show:' }).getByRole('link');
		expect(links.elements()).toHaveLength(2);
		expect(page.getByRole('link', { name: 'Money' }).element().getAttribute('aria-current')).toBe('true');
		expect(page.getByRole('link', { name: 'Everything' }).element().hasAttribute('aria-current')).toBe(false);

		await page.getByRole('link', { name: 'Everything' }).click();
		expect(picked).toEqual(['']);
	});

	it('follows a kind link on its own where the caller hands nothing', async () => {
		render(ActivityLog, {
			props: {
				lines: [],
				timeZone: 'America/New_York',
				kinds: { current: '', options: [{ kind: '', label: 'Everything', href: '#all' }] }
			}
		});

		await page.getByRole('link', { name: 'Everything' }).click();
		expect(location.hash).toBe('#all');
	});

	it('draws its icon as decoration', async () => {
		await setup([line('2024-11-19T14:31:00Z', 'Invoice paid')]);

		expect(page.getByRole('img').elements()).toHaveLength(0);
	});
});
