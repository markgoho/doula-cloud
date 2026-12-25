import { page, userEvent } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { componentOf } from '#testing/componentOf.js';
import ActivityLog from './ActivityLog.svelte';
import type { Properties } from './ActivityLog.types.js';

type Lines = Properties['lines'];

function setup(lines: Lines) {
	return render(componentOf<Properties>(ActivityLog), { props: { lines, timeZone: 'America/New_York' } });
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
		await render(ActivityLog, {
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

		const links = page.getByRole('navigation', { name: 'Show' }).getByRole('link');
		expect(links.elements()).toHaveLength(2);
		expect(page.getByRole('link', { name: 'Money' }).element().getAttribute('aria-current')).toBe('true');
		expect(page.getByRole('link', { name: 'Everything' }).element().hasAttribute('aria-current')).toBe(false);

		await page.getByRole('link', { name: 'Everything' }).click();
		expect(picked).toEqual(['']);
	});

	it('follows a kind link on its own where the caller hands nothing', async () => {
		await render(ActivityLog, {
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

describe('ActivityLog.svelte, read a page at a time (#3058)', () => {
	const first = [line('2024-11-19T14:31:00Z', 'Invoice paid')];

	it('says nothing of more where there is no more', async () => {
		await render(ActivityLog, {
			props: {
				lines: first,
				timeZone: 'America/New_York',
				more: { hasMore: false, isLoading: false, error: '', onLoadMore: () => {} }
			}
		});

		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('asks for the next page, then puts focus on its first line', async () => {
		let asked = 0;
		const view = await render(ActivityLog, {
			props: {
				lines: first,
				timeZone: 'America/New_York',
				more: { hasMore: true, isLoading: false, error: '', onLoadMore: () => asked++ }
			}
		});

		await page.getByRole('button', { name: 'Load more' }).click();
		expect(asked).toBe(1);

		await view.rerender({
			lines: [...first, line('2024-11-19T14:32:00Z', 'Invoice raised')],
			timeZone: 'America/New_York',
			more: { hasMore: false, isLoading: false, error: '', onLoadMore: () => asked++ }
		});

		await expect.poll(() => document.activeElement?.textContent).toContain('Invoice raised');
	});

	it('names a failed page and offers to try again', async () => {
		await render(ActivityLog, {
			props: {
				lines: first,
				timeZone: 'America/New_York',
				more: { hasMore: true, isLoading: false, error: "We couldn't load more activity.", onLoadMore: () => {} }
			}
		});

		await expect.element(page.getByText("We couldn't load more activity.")).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();
	});

	it('forgets a page that failed, so the next one still takes focus', async () => {
		const view = await render(ActivityLog, {
			props: {
				lines: first,
				timeZone: 'America/New_York',
				more: { hasMore: true, isLoading: false, error: '', onLoadMore: () => {} }
			}
		});
		await page.getByRole('button', { name: 'Load more' }).click();

		await view.rerender({
			lines: first,
			timeZone: 'America/New_York',
			more: { hasMore: true, isLoading: false, error: 'Failed', onLoadMore: () => {} }
		});

		await expect.element(page.getByText('Failed')).toBeVisible();

		await view.rerender({
			lines: [...first, line('2024-11-19T14:32:00Z', 'Invoice raised')],
			timeZone: 'America/New_York',
			more: { hasMore: false, isLoading: false, error: '', onLoadMore: () => {} }
		});

		expect(document.activeElement?.tagName).not.toBe('LI');
	});
});

const LONG_LABEL ='Consents to photos at the birth: Hospitalbirthcenterorhomebirthphotographyconsentquestion';

const counted: Lines[number] = {
	...line('2024-10-09T14:31:00Z', 'Answers changed: Allergies, Birth setting, Care provider and 2 more'),
	lists: [{ summary: 'All 5 answers changed', items: ['Allergies', 'Birth setting', 'Care provider', 'Pronouns', LONG_LABEL] }]
};

/*
 * A native <summary> is reached by its text, not a button role, and its
 * focus and the element's `open` are the facts under test: see
 * atoms/Details.svelte.spec.ts.
 */
describe('ActivityLog.svelte, a line that counts what it did not name (#3212)', () => {
	it('opens by keyboard to list every item, focus staying on the summary, and closes again', async () => {
		const { container } = await setup([counted]);
		const summary = container.querySelector('summary')!;
		await expect.element(page.getByText('Pronouns')).not.toBeVisible();

		summary.focus();
		await userEvent.keyboard('{Enter}');

		await expect.element(page.getByText('Pronouns')).toBeVisible();
		expect(page.getByRole('listitem').elements()).toHaveLength(6);
		expect(document.activeElement).toBe(summary);
		expect(summary.closest('details')!.open).toBe(true);

		await userEvent.keyboard('{Enter}');

		await expect.element(page.getByText('Pronouns')).not.toBeVisible();
		expect(document.activeElement).toBe(summary);
	});

	it('draws no summary for a line that names everything', async () => {
		const { container } = await setup([line('2024-10-09T14:31:00Z', 'Answers changed: Allergies')]);

		expect(container.querySelector('summary')).toBeNull();
	});

	it('keeps the opened list inside a 320px screen', async () => {
		await page.viewport(320, 700);
		const { container } = await setup([counted]);

		await page.getByText('All 5 answers changed').click();

		await expect.element(page.getByText(LONG_LABEL)).toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
		const log = container.querySelector('.log')!.getBoundingClientRect();
		expect(page.getByText(LONG_LABEL).element().getBoundingClientRect().right).toBeLessThanOrEqual(log.right);
	});
});
