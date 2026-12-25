import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { ConnectStart } from './+page.js';
import Page from './+page.svelte';
import { choose, request, search } from './page.fixture.js';

async function setup(data: ConnectStart) {
	await render(Page, { data });
}

describe('/connect-assistant', () => {
	it('offers each Practice, carrying what the assistant sent', async () => {
		await setup(choose);

		await expect
			.element(page.getByRole('link', { name: 'Hilltop Doulas' }))
			.toHaveAttribute('href', `/practices/practice-2/settings/assistants/connect${search}`);
		await expect
			.element(page.getByRole('link', { name: 'Go back to Claude' }))
			.toHaveAttribute('href', '/api/assistant/decline?assistant=claude&state=x');
	});

	it('says who can connect one, and offers the way back', async () => {
		await setup({ type: 'not-yours', request });

		await expect.element(page.getByText('Only an Owner or Admin of a Practice can connect an AI assistant.')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Go back to Claude' })).toBeVisible();
	});

	it('says assistants are not on yet', async () => {
		await setup({ type: 'not-on', request });

		await expect.element(page.getByText("AI assistants aren't on for your Practice yet.")).toBeVisible();
	});

	it('says a broken link is broken, with nowhere to go back to', async () => {
		await setup({ type: 'bad-link' });

		await expect.element(page.getByText(/Start again from the assistant/)).toBeVisible();
		expect(page.getByRole('link').elements()).toHaveLength(0);
	});
});
