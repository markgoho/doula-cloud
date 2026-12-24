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
			status: { label: 'Nobody on call', variant: 'warning', icon: 'phone-x' }
		});

		const link = page.getByRole('link', { name: 'Anne-Marie Ochieng-Whitfield', exact: true });
		await expect.element(link).toHaveAttribute('href', '/clients/1');
		await expect.element(link).toHaveAccessibleDescription(/39 weeks, due Dec 16.*Tomorrow, 9:00am/);
		expect(page.getByRole('link').elements()).toHaveLength(1);
		await expect.element(page.getByText('Nobody on call')).toBeVisible();
	});

	it('draws what it is given and nothing it is not', async () => {
		await render(ClientCard, { href: '/clients/2', name: 'Prince', line: 'Birth request' });

		await expect.element(page.getByText('Birth request')).toBeVisible();
		await expect.element(page.getByText('Nobody on call')).not.toBeInTheDocument();
		await expect.element(page.getByText('Priya')).not.toBeInTheDocument();
	});

	it('names every Doula in full, once', async () => {
		await render(ClientCard, { href: '/clients/3', name: 'Millie Boyd', line: 'In care', doulas });

		await expect.element(page.getByRole('link', { name: 'Millie Boyd' })).toHaveAccessibleDescription(/Yolanda Okonkwo-Fitzgerald.*Priya Raman/);
		await expect.element(page.getByText('Yolanda Okonkwo-Fitzgerald', { exact: true })).toBeVisible();
	});

	it('draws one circle for the Client and one before each Doula\u{2019}s name', async () => {
		const screen = await render(ClientCard, { href: '/clients/3', name: 'Millie Boyd', line: 'In care', doulas });

		// The circle is aria-hidden, so no accessible query can count them (case 2 of svelte-tests.md).
		expect(screen.container.querySelectorAll('.avatar')).toHaveLength(1 + doulas.length);
	});

	it('gives the link the id the list returns focus to', async () => {
		await render(ClientCard, { href: '/clients/4', name: 'Lena', line: 'In care', linkId: 'client-link-4', clientId: 'client-4' });

		await expect.element(page.getByRole('link', { name: 'Lena' })).toHaveAttribute('id', 'client-link-4');
	});

	it('draws a name alone, describing nothing, when there is nothing else to say', async () => {
		await render(ClientCard, { href: '/clients/6', name: 'Prince' });

		expect(page.getByRole('link', { name: 'Prince' }).element().hasAttribute('aria-describedby')).toBe(false);
	});

	it('draws what is owed on a line of its own', async () => {
		await render(ClientCard, { href: '/clients/7', name: 'Prince', owed: { label: '$750 owed', isLate: false } });

		await expect.element(page.getByText('$750 owed')).toBeVisible();
	});

	it('draws late money beside what comes first, in words the link is described by (#4523)', async () => {
		await render(ClientCard, {
			href: '/clients/7',
			name: 'Prince',
			owed: { label: '$1,250, 34 days overdue', isLate: true },
			status: { label: 'Nobody on call', variant: 'warning', icon: 'phone-x' }
		});

		await expect.element(page.getByRole('link', { name: 'Prince' })).toHaveAccessibleDescription(/\$1,250, 34 days overdue.*Nobody on call/);
	});

	it('leads a fact with its icon where it has one (#3760)', async () => {
		await render(ClientCard, { href: '/clients/6', name: 'Millie Boyd', facts: [{ label: 'Your fee', value: '$450.00', icon: 'coins' }, { label: 'Care', value: 'Birth' }] });

		const withIcon = page.getByRole('listitem').filter({ hasText: 'Your fee' });
		await expect.element(withIcon).toBeVisible();
		expect(withIcon.element().querySelector('svg')).not.toBeNull(); // no accessible signal: a decorative icon
		expect(page.getByRole('listitem').filter({ hasText: 'Care' }).element().querySelector('svg')).toBeNull();
	});

	it('draws facts as a label and its value, and puts the status on a line under the name', async () => {
		await render(ClientCard, {
			href: '/clients/6',
			name: 'Millie Boyd',
			facts: [
				{ label: 'Matched', value: 'name' },
				{ label: 'Care', value: 'Birth, active' }
			],
			status: { label: 'Nobody on call', variant: 'warning', icon: 'phone-x' }
		});

		await expect.element(page.getByText('Matched')).toBeVisible();
		await expect.element(page.getByText('Birth, active')).toBeVisible();
		const name = page.getByText('Millie Boyd', { exact: true }).first().element().getBoundingClientRect();
		const badge = page.getByText('Nobody on call').element().getBoundingClientRect();
		expect(badge.top).toBeGreaterThanOrEqual(name.bottom);
	});
});
