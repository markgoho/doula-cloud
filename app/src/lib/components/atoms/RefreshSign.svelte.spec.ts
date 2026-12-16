import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import RefreshSign from './RefreshSign.svelte';

// The sign has no role or name on purpose: a refresh behind a drawn page is not announced (#3603).
// So it is found by its place in the frame, case 2 of the query rule.
async function setup(isRefreshing: boolean) {
	const { container } = await render(RefreshSign, { isRefreshing });
	return container.querySelector<HTMLElement>('span')!;
}

describe('RefreshSign', () => {
	it('is hidden from assistive technology, so a refresh is never announced', async () => {
		const sign = await setup(true);

		expect(sign.getAttribute('aria-hidden')).toBe('true');
	});

	it('shows once a refresh has run past the delay', async () => {
		const sign = await setup(true);

		await expect.poll(() => getComputedStyle(sign).opacity, { timeout: 2000 }).toBe('1');
	});

	it('waits before it shows, so a quick refresh draws nothing', async () => {
		const sign = await setup(true);

		expect(getComputedStyle(sign).opacity).toBe('0');
	});

	it('draws nothing at rest, and takes no room', async () => {
		const sign = await setup(false);

		expect(getComputedStyle(sign).opacity).toBe('0');
		expect(getComputedStyle(sign).position).toBe('absolute');
	});
});
