import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import Disputes from './Disputes.svelte';

function answering(status: number, body: unknown) {
	return vi.fn<typeof fetch>(async () => Response.json(body, { status }));
}

beforeEach(async () => {
	await page.viewport(1440, 900);
});

describe('Disputes', () => {
	it('shows each open dispute with its Practice, amount and date', async () => {
		const fetcher = answering(200, {
			items: [
				{ practiceId: 'p-1', practiceName: 'Rooted Birth Collective', amountCents: 10_000, openedAt: '2026-03-05T03:00:00Z', forTesting: false }
			]
		});

		await render(Disputes, { fetcher, onsignedout: vi.fn() });

		const table = page.getByRole('table', { name: 'Open disputes' });
		await expect.element(table.getByRole('row', { name: 'Rooted Birth Collective $100.00 March 4, 2026' })).toBeVisible();
		expect(fetcher).toHaveBeenCalledWith('/api/disputes', { credentials: 'include' });
	});

	it('says there are none', async () => {
		await render(Disputes, { fetcher: answering(200, { items: [] }), onsignedout: vi.fn() });

		await expect.element(page.getByText('No open disputes')).toBeVisible();
	});

	it('hands a signed-out read to the page', async () => {
		const onsignedout = vi.fn();

		await render(Disputes, { fetcher: answering(401, { code: 'UNAUTHORIZED', message: 'Sign in.' }), onsignedout });

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalled());
	});
});
