import { describe, expect, it, vi } from 'vitest';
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
	it.each(['/', '/pricing', '/tools/contractor-doula-pay', '/help/contractor/on-call'])('is on %s, verbatim from #392', async (path) => {
		const tag = await tagAt(path);
		expect(tag?.getAttribute('src')).toBe('https://api.pirsch.io/pa.js');
		expect(tag?.dataset.code).toBe('MbvnhdqLauluFOdAKiUtNuHisLThCYam');
		expect(tag?.hasAttribute('defer')).toBe(true);
	});

	it.each(['/p/river-birth', '/p/river-birth/request'])("is not on a Practice's own page, %s (ADR-0046)", async (path) => {
		expect(await tagAt(path)).toBeNull();
	});
});
