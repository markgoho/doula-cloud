import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import type { Fetcher } from '#lib/fetcher.js';
import type { BackupBirth } from '#lib/findBackup.js';
import FindBackupDrawer from './FindBackupDrawer.svelte';

const births: BackupBirth[] = [
	{ engagementId: 'a', clientName: 'Millie Boyd', dueDate: '2027-01-04', start: '2027-01-10', end: '2027-01-11' },
	{ engagementId: 'b', clientName: 'Tessa Moreau', dueDate: '2027-01-29', start: '2027-01-10', end: '2027-01-10' }
];

const created = () => Response.json({ offerId: 'o', expiresAt: '2027-01-01T00:00:00Z' }, { status: 201 });
const refused = () => Response.json({ message: 'That address cannot be offered.' }, { status: 422, headers: { 'Content-Type': 'application/json' } });

async function setup(fetcher: Fetcher) {
	const onDone = vi.fn();
	await render(FindBackupDrawer, { open: true, practiceId: 'p', start: '2027-01-10', end: '2027-01-11', births, fetcher, onDone });
	return { onDone };
}

async function fill() {
	await page.getByLabelText('Email address').fill('lena@example.com');
	await page.getByLabelText('Fee for each birth').fill('500');
	await page.getByLabelText('Area').fill('Irondequoit');
}

describe('the Find a backup drawer', () => {
	it('names the days and lists each birth ticked', async () => {
		await setup(vi.fn());

		await expect.element(page.getByRole('heading', { name: 'Find a backup' })).toBeVisible();
		await expect.element(page.getByText('Jan 10 to Jan 11').first()).toBeVisible();
		await expect.element(page.getByRole('checkbox', { name: 'Millie Boyd, due Jan 4' })).toBeChecked();
		await expect.element(page.getByRole('checkbox', { name: 'Tessa Moreau, due Jan 29' })).toBeChecked();
	});

	it('asks for an address, a fee and a birth before it sends anything', async () => {
		const fetcher = vi.fn<Fetcher>();
		await setup(fetcher);

		await page.getByRole('button', { name: 'Send the Offer' }).click();
		await expect.element(page.getByText('Enter an email address')).toBeVisible();
		await expect.element(page.getByText('Enter a fee')).toBeVisible();
		await expect.element(page.getByText('Enter an area')).toBeVisible();

		await page.getByLabelText('Fee for each birth').fill('0');
		await page.getByRole('button', { name: 'Send the Offer' }).click();
		await expect.element(page.getByText('Enter a fee greater than zero')).toBeVisible();

		await page.getByRole('checkbox', { name: 'Millie Boyd, due Jan 4' }).click();
		await page.getByRole('checkbox', { name: 'Tessa Moreau, due Jan 29' }).click();
		await page.getByRole('button', { name: 'Send the Offer' }).click();
		await expect.element(page.getByText('Choose a birth')).toBeVisible();
		expect(fetcher).not.toHaveBeenCalled();
	});

	it('sends one Offer for each birth, then closes and says it is done', async () => {
		const fetcher = vi.fn<Fetcher>(async () => created());
		const { onDone } = await setup(fetcher);

		await fill();
		await page.getByRole('button', { name: 'Send the Offer' }).click();

		await vi.waitFor(() => expect(onDone).toHaveBeenCalledOnce());
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it('says which were sent and which were not, and sends only the rest when pressed again', async () => {
		let attempts = 0;
		const fetcher = vi.fn<Fetcher>(async (path) => {
			if (path.includes('/engagements/a/')) {
				attempts += 1;
				return attempts === 1 ? refused() : created();
			}
			return created();
		});
		const { onDone } = await setup(fetcher);

		await fill();
		await page.getByRole('button', { name: 'Send the Offer' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent(/Sent for Tessa Moreau\. Not sent for Millie Boyd \(.+\)\./);
		await expect.element(page.getByRole('checkbox', { name: 'Tessa Moreau, due Jan 29' })).not.toBeInTheDocument();
		expect(onDone).not.toHaveBeenCalled();

		await page.getByRole('button', { name: 'Send the rest' }).click();

		await vi.waitFor(() => expect(onDone).toHaveBeenCalledOnce());
		expect(fetcher).toHaveBeenCalledTimes(3);
	});

	it('says none were sent when every one is refused', async () => {
		await setup(vi.fn<Fetcher>(async () => refused()));

		await fill();
		await page.getByRole('button', { name: 'Send the Offer' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent(/None were sent\. Not sent for Millie Boyd .+; Tessa Moreau/);
	});
});
