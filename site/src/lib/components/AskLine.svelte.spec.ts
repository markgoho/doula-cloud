import { page } from 'vitest/browser';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import AskLine from './AskLine.svelte';

it('links its own words to the Q&A, and is left out of what the Q&A reads', async () => {
	await render(AskLine, { line: 'ask-needs' });
	const link = page.getByRole('link', { name: 'Ask if DoulaCloud does what you need' });
	await expect.element(link).toHaveAttribute('href', '/ask');
	expect(link.element().closest('[data-ways-in]')).not.toBeNull();
});
