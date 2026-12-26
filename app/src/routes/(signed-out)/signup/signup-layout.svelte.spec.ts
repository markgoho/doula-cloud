import { createRawSnippet } from 'svelte';
import { beforeEach, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page as testPage } from 'vitest/browser';
import Layout from './+layout.svelte';
import { signupDraft } from './signupJourney.svelte.js';

const children = createRawSnippet(() => ({ render: () => '<p>the page</p>' }));
const identity = { email: 'priya@example.com', firstName: 'Priya', lastName: 'Sharma', workState: '', practiceCount: 0 };

beforeEach(() => {
	signupDraft.clear();
});

describe('the signup layout (#3377)', () => {
	it('hands the journey who is signed in before the page draws', async () => {
		await render(Layout, { params: {}, data: { identity }, children });

		await expect.element(testPage.getByText('the page')).toBeVisible();
		expect(signupDraft.identity).toEqual(identity);
		expect(signupDraft.answers.email).toBe('priya@example.com');
	});

	it('hands it nobody when nobody is signed in', async () => {
		await render(Layout, { params: {}, data: { identity: undefined }, children });

		expect(signupDraft.identity).toBeUndefined();
	});
});
