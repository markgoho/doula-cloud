import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ClientCard from './ClientCard.svelte';
import '#lib/styles/app.css';

const doulas = [
	{ id: 'staff-1', name: 'Yolanda Okonkwo-Fitzgerald', firstName: 'Yolanda', lastName: 'Okonkwo-Fitzgerald' },
	{ id: 'staff-2', name: 'Priya Raman', firstName: 'Priya', lastName: 'Raman' }
];

describe('ClientCard', () => {
	it('is one link named for the Client, described by the rest of the card', async () => {
		await render(ClientCard, {
			href: '/clients/1',
			name: 'Anne-Marie Ochieng-Whitfield',
			line: '39 weeks, due Dec 16',
			visit: 'Tomorrow, 9:00am',
			status: { label: 'Gap', variant: 'warning' }
		});

		const link = page.getByRole('link', { name: 'Anne-Marie Ochieng-Whitfield', exact: true });
		await expect.element(link).toHaveAttribute('href', '/clients/1');
		await expect.element(link).toHaveAccessibleDescription(/39 weeks, due Dec 16.*Tomorrow, 9:00am/);
		expect(page.getByRole('link').elements()).toHaveLength(1);
		await expect.element(page.getByText('Gap')).toBeVisible();
	});

	it('draws what it is given and nothing it is not', async () => {
		await render(ClientCard, { href: '/clients/2', name: 'Prince', line: 'Birth request' });

		await expect.element(page.getByText('Birth request')).toBeVisible();
		await expect.element(page.getByText('Gap')).not.toBeInTheDocument();
		await expect.element(page.getByText('Priya')).not.toBeInTheDocument();
	});

	it('names every Doula once to a screen reader and by first name on screen', async () => {
		await render(ClientCard, { href: '/clients/3', name: 'Millie Boyd', line: 'In care', doulas });

		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toHaveAccessibleDescription(/Yolanda Okonkwo-Fitzgerald, Priya Raman/);
		await expect.element(page.getByText('Yolanda, Priya')).toBeVisible();
	});

	it('gives the link the id the list returns focus to', async () => {
		await render(ClientCard, { href: '/clients/4', name: 'Lena', line: 'In care', linkId: 'client-link-4', clientId: 'client-4' });

		await expect.element(page.getByRole('link', { name: 'Lena' })).toHaveAttribute('id', 'client-link-4');
	});

	it('draws a name alone, with its status beside it, when there is nothing else to say', async () => {
		await render(ClientCard, { href: '/clients/6', name: 'Prince', status: { label: 'Gap', variant: 'warning' } });

		const link = page.getByRole('link', { name: 'Prince' });
		expect(link.element().hasAttribute('aria-describedby')).toBe(false);
		await expect.element(page.getByText('Gap')).toBeVisible();
	});

	it('says a one-word name has no last name to the circle', async () => {
		await render(ClientCard, { href: '/clients/5', name: 'Prince', line: 'In care' });

		await expect.element(page.getByText('P', { exact: true })).toBeVisible();
	});

	it('draws facts as a label and its value, and puts the status on the line under the name', async () => {
		await render(ClientCard, {
			href: '/clients/6',
			name: 'Millie Boyd',
			facts: [
				{ label: 'Matched', value: 'name' },
				{ label: 'Care', value: 'Birth, active' }
			],
			status: { label: 'Gap', variant: 'warning' }
		});

		await expect.element(page.getByText('Matched')).toBeVisible();
		await expect.element(page.getByText('Birth, active')).toBeVisible();
		const name = page.getByText('Millie Boyd', { exact: true }).first().element().getBoundingClientRect();
		const badge = page.getByText('Gap').element().getBoundingClientRect();
		expect(badge.top).toBeGreaterThanOrEqual(name.bottom);
	});
});
