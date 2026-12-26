import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import FormActions from './FormActions.svelte';

const ACTS = createRawSnippet(() => ({
	render: () =>
		'<span style="display:contents"><button type="submit">Continue</button><button type="button">Cancel</button></span>'
}));

describe('FormActions', () => {
	it('draws the acts it is given, the submit first', async () => {
		await render(FormActions, { children: ACTS });

		const buttons = page.getByRole('button');
		await expect.element(buttons.first()).toHaveTextContent('Continue');
		await expect.element(buttons.last()).toHaveTextContent('Cancel');
	});

	it('holds its acts in one row that wraps, so a narrow container sets one act to a line', async () => {
		const view = await render(FormActions, { children: ACTS });

		const row = view.container.querySelector('cluster-l') as HTMLElement;
		expect(row.querySelectorAll('button')).toHaveLength(2);
		await expect.element(page.getByRole('link')).not.toBeInTheDocument();
	});

	it('ends with a Cancel to the screen the page was opened from', async () => {
		const view = await render(FormActions, { children: ACTS, cancelHref: '/account' });

		await expect.element(page.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/account');
		expect(view.container.querySelector('cluster-l')!.lastElementChild).toHaveTextContent('Cancel');
	});
});
