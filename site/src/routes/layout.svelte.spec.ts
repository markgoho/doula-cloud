import { describe, expect, it, vi } from 'vitest';
import { page as testPage } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Pricing from './pricing/+page.svelte';
import PageInLayout from './PageInLayout.svelte';

const state = vi.hoisted(() => ({ page: { url: new URL('https://doula.cloud/') } }));
vi.mock('$app/state', () => state);

async function tagAt(path: string): Promise<HTMLElement | null> {
	state.page.url = new URL(path, 'https://doula.cloud');
	await render(PageInLayout, { page: Pricing });
	return document.head.querySelector<HTMLElement>('script#pianjs');
}

describe("Pirsch's tag in the shared head (ADR-0016)", () => {
	it.each(['/', '/pricing', '/tools/contractor-doula-pay', '/help/contractor/on-call', '/p/river-birth', '/p/river-birth/request'])('is on %s, verbatim from #392', async (path) => {
		const tag = await tagAt(path);
		expect(tag?.getAttribute('src')).toBe('https://api.pirsch.io/pa.js');
		expect(tag?.dataset.code).toBe('MbvnhdqLauluFOdAKiUtNuHisLThCYam');
		expect(tag?.hasAttribute('defer')).toBe(true);
	});
});

describe('how wide a page is', () => {
	it.each([
		['/help', true],
		['/help/run-a-team/clients', true],
		['/helpful', false],
		['/pricing', false]
	])('at %s, takes the whole window: %s', async (path, isWhole) => {
		await testPage.viewport(1920, 1000);
		await tagAt(path);
		const lastLink = testPage.getByRole('banner').getByRole('link', { name: 'Compare' }).element();
		expect(lastLink.getBoundingClientRect().right > 1750).toBe(isWhole);
	});
});
