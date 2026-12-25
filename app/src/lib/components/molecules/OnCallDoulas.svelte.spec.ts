import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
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

	it('links each number it was sent, in a target a thumb can press, and nothing for a Doula without one', async () => {
		const doulas = [
			{ staffId: 'staff-1', name: 'Jo Park', phone: '+15855550142' },
			{ staffId: 'staff-2', name: 'Bethany Kroll' }
		];
		const { container, rerender } = await render(OnCallDoulas, { doulas, canCall: true });

		const call = page.getByRole('link', { name: 'Call Jo Park, (585) 555-0142' });
		await expect.element(call).toHaveAttribute('href', 'tel:+15855550142');
		expect(call.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
		expect(container.querySelectorAll('a')).toHaveLength(1);

		await rerender({ doulas, canCall: false });
		expect(container.querySelectorAll('a')).toHaveLength(0);
	});

	it('holds a long name and a full number at 320px', async () => {
		await page.viewport(320, 700);
		const { container } = await render(OnCallDoulas, {
			doulas: [{ staffId: 'staff-1', name: 'Wilhelmina-Alexandria Featherstonehaugh-Cholmondeley', phone: '+15855550142' }],
			canCall: true
		});
		expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
	});
});
