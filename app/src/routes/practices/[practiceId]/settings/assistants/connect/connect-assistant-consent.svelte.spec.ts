// jscpd:ignore-start -- the imports and the two vi.mock lines every route spec opens with, as the svelte-tests rule prescribes
import { page as testPage, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import { practiceSession, toPageState } from '../../../../../routeFixture.js';
import { connected, turnedOff, withAssistants } from '../page.fixture.js';
import { fixture } from './page.fixture.js';
import Page from './+page.svelte';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

// A fragment, so the browser "leaves" without the test page unloading.
const RETURN_TO = '#returned-to-claude';

async function setup({ roles = ['owner'], flags = withAssistants, search = '', assistants = connected, response = () => jsonResponse({ returnTo: RETURN_TO }) } = {}) {
	Object.assign(pageState, toPageState({ ...fixture, pageData: practiceSession(roles, flags) }));
	if (search) pageState.url = new URL(`https://example.test/practices/practice-1/settings/assistants/connect${search}`);
	apiFetchWithSession.mockImplementation((_path, init) =>
		Promise.resolve(init?.method === 'POST' ? response() : jsonResponse(assistants))
	);
	await render(Page, {});
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

afterEach(() => {
	history.replaceState({}, '', location.pathname + location.search);
});

describe('approving an AI assistant', () => {
	it('names the Practice, what it can do, and who gets what it reads', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Connect Claude' })).toBeVisible();
		await expect.element(testPage.getByText('Riverside Doula Collective')).toBeVisible();
		await expect.element(testPage.getByText("See a Client's record")).toBeVisible();
		await expect.element(testPage.getByText(/Anthropic gets that too/)).toBeVisible();
		await expect.element(testPage.getByText("Either way, you'll go back to claude.ai.")).toBeVisible();
	});

	it('connects by keyboard alone, then goes back to the assistant', async () => {
		await setup();
		const button = testPage.getByRole('button', { name: 'Connect Claude' });
		await expect.element(button).toBeVisible();

		await userEvent.keyboard('{Tab}');
		await expect.element(button).toHaveFocus();
		await userEvent.keyboard('{Enter}');

		await vi.waitFor(() => expect(location.hash).toBe(RETURN_TO));
		const [path, init] = apiFetchWithSession.mock.calls.find((call) => call[1]?.method === 'POST')!;
		expect(path).toBe('/api/practices/practice-1/assistants');
		expect(JSON.parse(bodyText(init))).toEqual({
			assistant: 'claude',
			challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
			state: 'x'
		});
	});

	it('takes a no back to the assistant', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: "Don't connect" }))
			.toHaveAttribute('href', '/api/assistant/decline?assistant=claude&state=x');
	});

	it('stays, and says why, when it is refused', async () => {
		await setup({ response: () => jsonResponse({ message: 'AI assistants are off for this Practice' }, 409) });

		await testPage.getByRole('button', { name: 'Connect Claude' }).click();

		await expect.element(testPage.getByText('AI assistants are off for this Practice')).toBeVisible();
		expect(location.hash).toBe('');
	});

	it('tells an Admin it can suggest Contract terms and plan questions', async () => {
		await setup({ roles: ['admin'] });

		await expect.element(testPage.getByText(/^Suggest wording for your Contract terms and plan questions/)).toBeVisible();
	});

	it.each([
		['a Doula', { roles: ['doula'] }, 'Only an Owner or Admin of a Practice can connect an AI assistant.'],
		['a Practice they are not on for', { flags: {} as typeof withAssistants }, "AI assistants aren't on for your Practice yet."],
		['a Practice where an Owner turned them off', { assistants: turnedOff }, /An Owner can turn them on in Settings/],
		['a broken link', { search: '?assistant=claude' }, /Start again from the assistant/]
	])('offers nothing to approve to %s', async (_who, options, words) => {
		await setup(options);

		await expect.element(testPage.getByText(words)).toBeVisible();
		expect(testPage.getByRole('button').elements()).toHaveLength(0);
	});
});
