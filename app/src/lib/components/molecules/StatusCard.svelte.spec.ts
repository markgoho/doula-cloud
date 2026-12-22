import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import StatusCard from './StatusCard.svelte';
import '#lib/styles/app.css';

const raw = (html: string) => createRawSnippet(() => ({ render: () => `<span>${html}</span>` }));

describe('StatusCard', () => {
	it('heads the record with its answer and day, then its name and figure', async () => {
		await render(StatusCard, {
			hue: 'success',
			icon: 'check-circle',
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

	it('takes the warning hue for what asks something of the reader', async () => {
		await render(StatusCard, { hue: 'warning', icon: 'receipt', status: 'To pay', title: 'Invoice', figure: '$750.00' });

		await expect.element(page.getByText('To pay')).toBeVisible();
		await expect.element(page.getByText('$750.00')).toBeVisible();
	});

	it('draws what it is given and nothing it is not', async () => {
		await render(StatusCard, { hue: 'neutral', icon: 'x', status: 'Declined', title: 'Lena Vasquez' });

		await expect.element(page.getByText('Declined')).toBeVisible();
		expect(page.getByText('$').all()).toHaveLength(0);
		expect(page.getByRole('button').all()).toHaveLength(0);
	});

	it('wraps an email address in the card rather than clipping it, so the keyboard reads all of it (#3097)', async () => {
		const address = 'avery.long-email-address-for-testing-overflow@example-agency.org';
		await render(StatusCard, { hue: 'accent', icon: 'x', status: 'Awaiting a decision', title: address });

		const name = page.getByText(address);
		await expect.element(name).not.toHaveAttribute('title');
		const element = name.element();
		expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
		expect(getComputedStyle(element).textOverflow).not.toBe('ellipsis');
	});

	it('draws no name line where the status and figure say what it is', async () => {
		await render(StatusCard, { hue: 'warning', icon: 'receipt', status: 'To pay', figure: '$750.00' });

		await expect.element(page.getByText('To pay')).toBeVisible();
		await expect.element(page.getByText('$750.00')).toBeVisible();
		expect(page.getByText('Invoice').all()).toHaveLength(0);
	});

	it('lets a name with spaces wrap and gives it no title', async () => {
		await render(StatusCard, { hue: 'accent', icon: 'x', status: 'Declined', title: 'Lena Vasquez' });

		await expect.element(page.getByText('Lena Vasquez')).not.toHaveAttribute('title');
	});

	it('holds the record\'s own facts and, when given one, a footer', async () => {
		await render(StatusCard, {
			hue: 'accent',
			icon: 'clock-counter-clockwise',
			status: 'Not paid yet',
			title: 'Lena Vasquez',
			children: raw('A fact'),
			foot: raw('An act')
		});

		await expect.element(page.getByText('A fact')).toBeVisible();
		await expect.element(page.getByText('An act')).toBeVisible();
	});

	it('draws a plain title, with no link, when it is given no address', async () => {
		await render(StatusCard, { hue: 'accent', icon: 'x', status: 'Active', title: 'Birth' });

		expect(page.getByRole('link').all()).toHaveLength(0);
	});

	it('makes the title its one link, named by its words, with a visible focus ring and a target of 24px or more', async () => {
		await render(StatusCard, { hue: 'accent', icon: 'hand-heart', status: 'Active', title: 'Birth', href: '/engagements/1' });

		const link = page.getByRole('link', { name: 'Birth', exact: true });
		await expect.element(link).toHaveAttribute('href', '/engagements/1');
		expect(page.getByRole('link').all()).toHaveLength(1);

		const box = link.element().getBoundingClientRect();
		expect(box.height).toBeGreaterThanOrEqual(24);
		expect(box.width).toBeGreaterThanOrEqual(24);

		(link.element() as HTMLElement).focus();
		const style = getComputedStyle(link.element());
		expect(style.outlineStyle).toBe('solid');
		expect(Number(style.outlineWidth.replace('px', ''))).toBeGreaterThan(0);
	});

	it('lets a linked title with no space in it wrap rather than clip', async () => {
		const address = 'avery.long-email-address-for-testing-overflow@example-agency.org';
		await render(StatusCard, { hue: 'accent', icon: 'x', status: 'Active', title: address, href: '/engagements/1' });

		await expect.element(page.getByRole('link', { name: address })).not.toHaveAttribute('title');
	});
});
