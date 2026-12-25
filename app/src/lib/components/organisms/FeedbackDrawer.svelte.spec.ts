import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { componentOf } from '#testing/componentOf.js';
import FeedbackDrawer from './FeedbackDrawer.svelte';
import type { Properties } from './FeedbackDrawer.types.js';

async function setup({ roleAndPractice }: { roleAndPractice?: string } = {}) {
	const onSend = vi.fn<Properties['onSend']>().mockResolvedValue(undefined);
	const screen = await render(componentOf<Properties, { open: () => void }>(FeedbackDrawer), {
		email: 'alex@example.test',
		drawerHeading: 'Send feedback',
		introText: 'We read every piece.',
		destination: 'This goes to the team.',
		sentBy: 'the team',
		roleAndPractice,
		onSend
	});
	return { onSend, component: screen.component };
}

describe('FeedbackDrawer', () => {
	it('draws no bar, and opens the drawer with its heading and intro when the host calls open()', async () => {
		const { component } = await setup();

		await expect.element(page.getByRole('button', { name: 'Tell us what you think' })).not.toBeInTheDocument();
		component.open();

		await expect.element(page.getByRole('dialog', { name: 'Send feedback' })).toBeVisible();
		await expect.element(page.getByText('We read every piece.')).toBeVisible();
		await expect.element(page.getByText('This goes to the team.')).toBeVisible();
	});

	it('closes the drawer and says who will reply once the feedback is sent', async () => {
		const { onSend, component } = await setup();

		component.open();
		await page.getByRole('radio').first().click();
		await page.getByLabelText('Tell us more').fill('The save button is hard to find.');
		await page.getByRole('button', { name: /^Send/ }).click();

		await expect.element(page.getByText('alex@example.test', { exact: false })).toBeVisible();
		expect(onSend).toHaveBeenCalledOnce();
	});
});
