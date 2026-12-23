import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import OnCallDoulas from './OnCallDoulas.svelte';

async function setup({ readerId }: { readerId?: string } = {}) {
	const { container } = await render(OnCallDoulas, {
		doulas: [
			{ staffId: 'staff-1', name: 'Jo Park' },
			{ staffId: 'staff-2', name: 'Jo Park' }
		],
		readerId
	});
	return { container };
}

describe('OnCallDoulas', () => {
	it('names two Doulas who share a name, each with a circle', async () => {
		const { container } = await setup();

		await expect.element(page.getByText('On call')).toBeVisible();
		expect(page.getByText('Jo Park', { exact: true }).elements()).toHaveLength(2);
		expect(container.querySelectorAll('.avatar')).toHaveLength(2);
	});

	it('calls the reader “You”', async () => {
		await setup({ readerId: 'staff-2' });

		await expect.element(page.getByText('You', { exact: true })).toBeVisible();
		expect(page.getByText('Jo Park', { exact: true }).elements()).toHaveLength(1);
	});
});
