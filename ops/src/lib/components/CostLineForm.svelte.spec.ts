import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { SERVICE_PROBLEM } from '../session.ts';
import CostLineForm from './CostLineForm.svelte';

const entered = {
	month: '2026-10',
	vendor: 'Example Mail',
	kind: 'platform',
	source: 'entered',
	amountCents: 123_450,
	note: 'Invoice 41',
	enteredBy: 'Mark Goho',
	enteredAt: '2026-11-02T14:00:00Z'
};

async function setup(fetcher: typeof fetch, month: string | undefined = '2026-10') {
	const onsignedout = vi.fn();
	const freshIdToken = vi.fn(async () => 'fresh-token');
	await render(CostLineForm, { month, operator: { name: 'Mark Goho', email: 'mark@example.com', hasPasskey: false }, stepUp: { freshIdToken }, onsignedout, fetcher });
	return { onsignedout, freshIdToken };
}

async function fillIn() {
	await page.getByLabelText('Vendor').fill('Example Mail');
	await page.getByRole('radio', { name: 'Platform' }).click();
	await page.getByLabelText('Amount in dollars').fill('1,234.50');
	await page.getByLabelText('Note').fill('Invoice 41');
	await page.getByLabelText('Password').fill('pw');
	await page.getByLabelText('Authenticator app code').fill('123456');
}

const stepUpAccepted = () => new Response(undefined, { status: 204 });

describe('CostLineForm', () => {
	it('asks for the line of the month it was sent from', async () => {
		await setup(vi.fn<typeof fetch>(), '2026-10');

		await expect.element(page.getByRole('heading', { level: 1, name: 'Enter a cost line for October 2026' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Enter the line' })).toBeVisible();
	});

	it('sends the line after a fresh code and says what was entered', async () => {
		const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(stepUpAccepted()).mockResolvedValueOnce(Response.json(entered));
		const { freshIdToken } = await setup(fetcher);
		await fillIn();

		await page.getByRole('button', { name: 'Enter the line' }).click();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Cost line entered' })).toBeVisible();
		await expect.element(page.getByText('$1,234.50')).toBeVisible();
		await expect.element(page.getByText('Platform', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Back to Unit cost' })).toHaveAttribute('href', '/costs?month=2026-10');
		expect(freshIdToken).toHaveBeenCalledWith('mark@example.com', 'pw', '123456');
		const [path, init] = fetcher.mock.calls.at(1) ?? [];
		expect(path).toBe('/api/costs/lines');
		expect(init?.body).toBe('{"month":"2026-10","vendor":"Example Mail","kind":"platform","amountCents":123450,"note":"Invoice 41"}');
	});

	it('clears the form for another line', async () => {
		const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(stepUpAccepted()).mockResolvedValueOnce(Response.json(entered));
		await setup(fetcher);
		await fillIn();
		await page.getByRole('button', { name: 'Enter the line' }).click();

		await page.getByRole('link', { name: 'Enter another line' }).click();

		await expect.element(page.getByLabelText('Vendor')).toHaveValue('');
		await expect.element(page.getByLabelText('Amount in dollars')).toHaveValue('');
		await expect.element(page.getByRole('radio', { name: 'Platform' })).not.toBeChecked();
	});

	it('names what is missing before anything is sent', async () => {
		const fetcher = vi.fn<typeof fetch>();
		await setup(fetcher);

		await page.getByRole('button', { name: 'Enter the line' }).click();

		await expect.element(page.getByRole('link', { name: 'Enter the vendor' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Select Platform or Overhead' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Enter the amount' })).toBeVisible();
		expect(fetcher).not.toHaveBeenCalled();
	});

	it('puts a refusal from doula-ops beside its field', async () => {
		const refusal = {
			code: 'INVALID_ARGUMENT',
			message: 'Check the line and send it again.',
			details: { vendor: 'GCP’s cost comes from the billing export, so it is not entered.' }
		};
		const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(stepUpAccepted()).mockResolvedValueOnce(Response.json(refusal, { status: 400 }));
		await setup(fetcher);
		await fillIn();

		await page.getByRole('button', { name: 'Enter the line' }).click();

		await expect.element(page.getByRole('link', { name: refusal.details.vendor })).toBeVisible();
	});

	it('asks for the code again when doula-ops does', async () => {
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(stepUpAccepted())
			.mockResolvedValueOnce(Response.json({ code: 'SECOND_FACTOR_REQUIRED', message: 'Enter a new code.' }, { status: 403 }));
		await setup(fetcher);
		await fillIn();

		await page.getByRole('button', { name: 'Enter the line' }).click();

		await expect.element(page.getByRole('link', { name: 'Enter the code your authenticator app shows now to do this.' })).toBeVisible();
	});

	it('says the service has a problem when the request throws', async () => {
		const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(stepUpAccepted()).mockRejectedValueOnce(new TypeError('Failed to fetch'));
		await setup(fetcher);
		await fillIn();

		await page.getByRole('button', { name: 'Enter the line' }).click();

		await expect.element(page.getByText(SERVICE_PROBLEM).first()).toBeVisible();
	});

	it('hands a signed-out operator to the sign-in', async () => {
		const fetcher = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(stepUpAccepted())
			.mockResolvedValueOnce(Response.json({ code: 'UNAUTHORIZED', message: 'Sign in.' }, { status: 401 }));
		const { onsignedout } = await setup(fetcher);
		await fillIn();

		await page.getByRole('button', { name: 'Enter the line' }).click();

		await expect.poll(() => onsignedout).toHaveBeenCalled();
	});

	it('asks for a month when it was sent from none, or from a bad one', async () => {
		for (const month of [undefined, '2026-13', 'October']) {
			const { unmount } = await render(CostLineForm, {
				month,
				operator: { name: 'Mark Goho', email: 'mark@example.com', hasPasskey: false },
				stepUp: { freshIdToken: vi.fn() },
				onsignedout: vi.fn(),
				fetcher: vi.fn<typeof fetch>()
			});

			await expect.element(page.getByRole('heading', { level: 1, name: 'Enter a cost line' })).toBeVisible();
			await expect.element(page.getByRole('link', { name: 'Choose a month on Unit cost' })).toHaveAttribute('href', '/costs');
			await unmount();
		}
	});
});
