// jscpd:ignore-start -- the imports and the vi.mock lines every route spec opens with, as the svelte-tests rule prescribes
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import { captureLanding } from '#lib/testOutcome.js';
import { toApiResponder, toPageState, type RouteFixture } from '../../../../../routeFixture.js';
import { asDoula, fixture, nothing, questions, questionsSuggestion, termsAsAdmin, termsSuggestion } from './page.fixture.js';
import Page from './+page.svelte';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

const GONE = 'This Suggestion is no longer waiting. Go back to Settings to see what is.';

async function setup({ subject = {}, isGone = false }: { subject?: Partial<RouteFixture>; isGone?: boolean } = {}) {
	const shown = { ...fixture, ...subject } as RouteFixture;
	Object.assign(pageState, toPageState(shown));
	const read = toApiResponder(shown);
	const sent: { path: string; method: string; body?: unknown }[] = [];
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (init?.method === undefined) return read(path);
		const body = bodyText(init);
		sent.push({ path, method: init.method, ...(body && { body: JSON.parse(body) as unknown }) });
		return Promise.resolve(isGone ? jsonResponse({ message: GONE }, 409) : jsonResponse({}));
	});
	await render(Page, {});
	return { sent };
}

const base = '/api/practices/practice-1';

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
});

describe('reading a Suggestion', () => {
	it('shows the wording suggested beside the wording in use, and who and what it came from', async () => {
		await setup();

		await expect.element(testPage.getByText(/We never share a photograph/)).toBeVisible();
		await expect.element(testPage.getByText('We come when labor starts.')).toBeVisible();
		await expect.element(testPage.getByText(/^From Claude, connected by Anne-Marie Ochieng-Whitfield/)).toBeVisible();
	});

	it('saves the terms as an Owner, and goes back saying so', async () => {
		const { sent } = await setup();
		const landing = captureLanding(goto);

		await testPage.getByRole('button', { name: 'Save', exact: true }).click();

		await vi.waitFor(() => expect(landing.message).toBe('Contract terms saved.'));
		expect(landing.href).toBe('/practices/practice-1/settings/assistants');
		expect(sent).toEqual([
			{ path: `${base}/contract-template`, method: 'PUT', body: { prose: termsSuggestion.terms, suggestionId: 'suggestion-1' } }
		]);
	});

	it("shows a question's choices, and saves the questions as an Admin", async () => {
		const { sent } = await setup({ subject: questions });
		const landing = captureLanding(goto);

		await expect.element(testPage.getByText('Choose one: Bassinet, Crib, Not decided yet')).toBeVisible();
		await testPage.getByRole('button', { name: 'Save', exact: true }).click();

		await vi.waitFor(() => expect(landing.message).toBe('Care Plan questions saved.'));
		expect(sent).toEqual([
			{
				path: `${base}/plan-templates/care_plan`,
				method: 'PUT',
				body: { planType: 'care_plan', fields: questionsSuggestion.questions, suggestionId: 'suggestion-2' }
			}
		]);
	});

	it('discards it after asking', async () => {
		const { sent } = await setup();
		const landing = captureLanding(goto);

		await testPage.getByRole('button', { name: 'Discard', exact: true }).click();
		await testPage.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();

		await vi.waitFor(() => expect(landing.message).toBe('Suggestion discarded.'));
		expect(sent).toEqual([{ path: `${base}/suggestions/contract_terms/suggestion-1`, method: 'DELETE' }]);
	});

	it('says so, and stays, when a newer one took its place', async () => {
		await setup({ isGone: true });

		await testPage.getByRole('button', { name: 'Save', exact: true }).click();

		await expect.element(testPage.getByText(GONE)).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('lets an Admin read suggested terms, and neither save nor discard them', async () => {
		await setup({ subject: termsAsAdmin });

		await expect.element(testPage.getByText('Only an Owner can save or discard this.')).toBeVisible();
		expect(testPage.getByRole('button').elements()).toHaveLength(0);
	});

	it('says when nothing is waiting, and gives a Doula nothing to read', async () => {
		await setup({ subject: nothing });
		await expect.element(testPage.getByText('No Suggestion waiting')).toBeVisible();

		apiFetchWithSession.mockClear();
		await setup({ subject: asDoula });
		await expect.element(testPage.getByText(/Only an Owner or Admin/)).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});
