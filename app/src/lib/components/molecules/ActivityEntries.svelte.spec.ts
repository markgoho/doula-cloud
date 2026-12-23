import type { ComponentProps } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { ActivityEntryView } from '#lib/activityEntry.js';
import ActivityEntries from './ActivityEntries.svelte';
import '#lib/styles/app.css';

function setup(properties: ComponentProps<typeof ActivityEntries>) {
	return render(ActivityEntries, { props: properties });
}

const entry = (id: string, overrides: Partial<ActivityEntryView> = {}): ActivityEntryView => ({
	id,
	at: '2026-12-16T14:40:00Z',
	icon: 'calendar-blank',
	title: `Title ${id}`,
	meta: 'Priya Raman, 9:40am',
	isSmall: false,
	isAlarm: false,
	...overrides
});

describe('ActivityEntries.svelte', () => {
	it('draws the title, the subject, the value and who and when as one list item', async () => {
		await setup({
			entries: [entry('a', { title: 'Visit moved', href: '/visit', subject: 'Millie Boyd', value: { was: 'Dec 17', now: 'Dec 18' } })]
		});

		const item = page.getByRole('listitem');
		await expect.element(item.getByRole('link', { name: 'Visit moved' })).toHaveAttribute('href', '/visit');
		await expect.element(item.getByText('Millie Boyd')).toBeVisible();
		await expect.element(item.getByText(/^From\s*Dec 17\s*to\s*Dec 18$/)).toBeVisible();
		await expect.element(item.getByText('Priya Raman, 9:40am')).toHaveAttribute('datetime', '2026-12-16T14:40:00Z');
	});

	it('breaks an unbroken word in a value rather than widening past 320px', async () => {
		await page.viewport(320, 640);
		await setup({ entries: [entry('long', { value: { fact: `Reason: ${'x'.repeat(200)}` } })], size: 'moments' });

		const list = page.getByRole('list').element();
		expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
	});

	it('leaves an entry that opens nothing plain, and draws a fact as it is', async () => {
		await setup({ entries: [entry('b', { title: 'Clients downloaded', value: { fact: '16 Clients' } })], label: 'Activity' });

		await expect.element(page.getByRole('list', { name: 'Activity' })).toBeVisible();
		await expect.element(page.getByText('Clients downloaded')).toBeVisible();
		await expect.element(page.getByRole('link')).not.toBeInTheDocument();
		await expect.element(page.getByText('16 Clients')).toBeVisible();
	});

	it('folds a run of small entries behind how many, and leaves a lone small one out in the open', async () => {
		await setup({
			size: 'moments',
			folds: true,
			entries: [
				entry('c', { isSmall: true }),
				entry('d', { isAlarm: true }),
				entry('e', { isSmall: true }),
				entry('f', { isSmall: true })
			]
		});

		await expect.element(page.getByText('Title c')).toBeVisible();
		await expect.element(page.getByText('Title e')).not.toBeVisible();
		await page.getByText('2 small changes').click();
		await expect.element(page.getByText('Title e')).toBeVisible();
		await expect.element(page.getByText('Title f')).toBeVisible();
	});

	it('draws every entry, small ones too, when nothing folds', async () => {
		await setup({ arrangement: 'row', entries: [entry('g', { isSmall: true }), entry('h', { isSmall: true })] });

		await expect.element(page.getByText('Title g')).toBeVisible();
		await expect.element(page.getByText('Title h')).toBeVisible();
		await expect.element(page.getByText(/small changes/)).not.toBeInTheDocument();
	});
});
