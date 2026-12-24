import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import InvoiceVisits from './InvoiceVisits.svelte';

describe('InvoiceVisits', () => {
	it('lists one Visit twice where a correction moved its hours from one kind to the other', async () => {
		await render(InvoiceVisits, {
			timeZone: 'America/New_York',
			visits: [
				{ visitId: 'a', kind: 'daytime', minutes: -240, day: '2025-12-03', doulaName: 'Priya Raman' },
				{ visitId: 'a', kind: 'overnight', minutes: 240, day: '2025-12-03', doulaName: 'Priya Raman' }
			]
		});

		await expect.element(page.getByRole('listitem').nth(0)).toHaveTextContent('4 hours less, daytime Dec 3, 2025 Priya Raman');
		await expect.element(page.getByRole('listitem').nth(1)).toHaveTextContent('4 hours overnight Dec 3, 2025 Priya Raman');
	});
});
