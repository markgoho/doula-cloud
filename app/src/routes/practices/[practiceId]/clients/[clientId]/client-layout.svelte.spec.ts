import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { clearPageOverride, overridePage } from '#lib/appState.svelte.js';
import Layout from './+layout.svelte';

vi.mock('$app/state', () => import('#testing/routePage.js'));

function open(clientId: string) {
	overridePage({
		params: { practiceId: 'practice-1', clientId },
		url: new URL(`https://example.test/practices/practice-1/clients/${clientId}`),
		data: {}
	});
}

afterEach(clearPageOverride);

describe("the pages under one Client's address", () => {
	it('are drawn afresh when the address names another Client', async () => {
		let draws = 0;
		open('first');
		await render(Layout, {
			children: createRawSnippet(() => ({
				render: () => '<p>the record</p>',
				setup: () => {
					draws += 1;
				}
			}))
		});
		await expect.element(page.getByText('the record')).toBeVisible();
		expect(draws).toBe(1);

		open('second');

		await expect.poll(() => draws).toBe(2);
		await expect.element(page.getByText('the record')).toBeVisible();
	});
});
