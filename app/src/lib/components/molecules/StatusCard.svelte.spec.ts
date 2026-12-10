import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import StatusCard from './StatusCard.svelte';

const raw = (html: string) => createRawSnippet(() => ({ render: () => `<span>${html}</span>` }));

describe('StatusCard', () => {
	it('heads the record with its answer and day, then its name and figure', async () => {
		await render(StatusCard, {
			hue: 'success',
			icon: 'check',
			status: 'Paid',
			day: 'Nov 2',
			title: 'Marisol Ortiz',
			figure: '$600.00',
			figureNote: 'Sep 2 to Oct 24'
		});

		await expect.element(page.getByText('Paid')).toBeVisible();
		await expect.element(page.getByText('Nov 2')).toBeVisible();
		await expect.element(page.getByText('Marisol Ortiz')).toBeVisible();
		await expect.element(page.getByText('$600.00')).toBeVisible();
		await expect.element(page.getByText('Sep 2 to Oct 24')).toBeVisible();
	});

	it('draws what it is given and nothing it is not', async () => {
		await render(StatusCard, { hue: 'neutral', icon: 'x', status: 'Declined', title: 'Lena Vasquez' });

		await expect.element(page.getByText('Declined')).toBeVisible();
		expect(page.getByText('$').all()).toHaveLength(0);
		expect(page.getByRole('button').all()).toHaveLength(0);
	});

	it('keeps an email address on one line and hands over the whole of it as a title', async () => {
		const address = 'avery.long-email-address-for-testing-overflow@example-agency.org';
		await render(StatusCard, { hue: 'info', icon: 'x', status: 'Awaiting a decision', title: address });

		await expect.element(page.getByText(address)).toHaveAttribute('title', address);
	});

	it('lets a name with spaces wrap and gives it no title', async () => {
		await render(StatusCard, { hue: 'info', icon: 'x', status: 'Declined', title: 'Lena Vasquez' });

		await expect.element(page.getByText('Lena Vasquez')).not.toHaveAttribute('title');
	});

	it('holds the record\'s own facts and, when given one, a footer', async () => {
		await render(StatusCard, {
			hue: 'info',
			icon: 'clock-counter-clockwise',
			status: 'Not paid yet',
			title: 'Lena Vasquez',
			children: raw('A fact'),
			foot: raw('An act')
		});

		await expect.element(page.getByText('A fact')).toBeVisible();
		await expect.element(page.getByText('An act')).toBeVisible();
	});
});
