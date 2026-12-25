import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '../../../app/src/lib/styles/app.css';
import Layout from './+layout.svelte';

vi.mock('$app/navigation', () => ({ beforeNavigate: vi.fn(), goto: vi.fn() }));
vi.mock('$app/state', () => ({ page: { data: {}, url: new URL('http://localhost/sign-in') }, updated: { current: false } }));

const atMount = vi.fn();
const children = createRawSnippet(() => ({
	render: () => '<stack-l id="spaced" space="3rem"><p>One</p><p>Two</p></stack-l>',
	setup: () => {
		atMount(customElements.get('stack-l') !== undefined);
	}
}));

describe('the ops layout', () => {
	it('registers the layout primitives, so a shared piece spaces itself by its attribute', async () => {
		await render(Layout, { children });

		const stack = document.querySelector('#spaced') as HTMLElement;
		await expect.poll(() => getComputedStyle(stack).rowGap).toBe('48px');
		expect(atMount).toHaveBeenCalledWith(true);
	});
});
