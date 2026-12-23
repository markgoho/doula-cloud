import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import StaffName from './StaffName.svelte';

describe('StaffName', () => {
	it('draws the person\u{2019}s circle before their name', async () => {
		const screen = await render(StaffName, { staffId: 'staff-1', name: 'Rowan Petrosyan' });

		await expect.element(page.getByText('Rowan Petrosyan')).toBeVisible();
		// The circle is aria-hidden, so no accessible query can find it (case 2 of svelte-tests.md).
		expect(screen.container.querySelectorAll(':scope .avatar + .name')).toHaveLength(1);
	});
});
