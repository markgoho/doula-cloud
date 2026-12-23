import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { noteWrite } from '#lib/heldReads.svelte.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { componentOf } from '#testing/componentOf.js';
import { planOf, planSetup, type PlanSetup } from '#testing/planSection.js';
import { loadFailure } from '#testing/sectionPane.js';
import { settle } from '#testing/sectionCalls.js';
import CarePlanPaneComponent from './CarePlanPane.svelte';
import type { Properties } from './CarePlanPane.types.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const CarePlanPane = componentOf<Properties>(CarePlanPaneComponent);
const carePlan = planOf('care_plan');

async function setup(options?: PlanSetup, properties: Partial<Properties> = {}) {
	await page.viewport(1280, 900);
	const set = planSetup('care_plan', options);
	await set.section.load();
	await render(CarePlanPane, {
		section: set.section,
		clientName: 'Millie Boyd',
		timeZone: 'America/New_York',
		isClientErased: false,
		erasedBecause: () => {},
		loadFailure,
		...properties
	});
	return set;
}

const button = (name: string) => page.getByRole('button', { name, exact: true });

beforeEach(() => {
	apiFetchWithSession.mockReset();
	noteWrite('/api/practices/practice-1/between-cases');
});

describe('the Care Plan pane', () => {
	// #3032: the Care Plan is a briefing: every question, answered or not,
	// and no whole-plan form.
	it('reads every question, answered or not, with no editor open', async () => {
		await setup({ stored: carePlan });

		await expect.element(page.getByText('Only Staff see this; Millie Boyd never does.')).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 3, name: 'Labor' })).toBeVisible();
		await expect.element(page.getByText('Music', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Quiet', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Lighting', { exact: true })).toBeVisible();
		await expect.element(button('Change: Music')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Add' })).toBeVisible();
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
		expect(button('Change the Care Plan').elements()).toHaveLength(0);
	});

	it('saves one answer on its own, puts it back, and says Saved. under it with focus', async () => {
		await setup({
			stored: planOf('care_plan', { lastEdited: { at: '2026-10-24T15:00:00Z', by: 'Priya Raman' } }),
			onPatch: ([change]) =>
				jsonResponse(
					planOf('care_plan', {
						answers: { music: 'Quiet', lights: change?.answer as string },
						lastEdited: { at: '2026-12-01T15:00:00Z', by: 'Renata Alvarez' }
					})
				)
		});

		await page.getByRole('button', { name: 'Add' }).click();
		await page.getByLabelText('Lighting').fill('Low');
		await button('Save').click();

		await expect.element(page.getByText('Low', { exact: true })).toBeVisible();
		await expect.element(page.getByText(/Last changed Dec 1, 2026 by Renata Alvarez/)).toBeVisible();
		await expect.element(page.getByRole('status')).toHaveTextContent('Saved.');
		await expect.element(page.getByRole('status')).toHaveFocus();
	});

	it('cancels an answer on Escape, keeps the answer, and returns focus to its pencil', async () => {
		await setup({ stored: carePlan });

		await button('Change: Music').click();
		await expect.element(page.getByLabelText('Music')).toHaveFocus();
		await userEvent.keyboard('{Escape}');

		await expect.element(page.getByText('Quiet', { exact: true })).toBeVisible();
		await expect.element(button('Change: Music')).toHaveFocus();
		expect(page.getByLabelText('Music').elements()).toHaveLength(0);
	});

	it('opens one answer at a time', async () => {
		await setup({ stored: carePlan });

		await button('Change: Music').click();
		await page.getByRole('button', { name: 'Add' }).click();

		await expect.element(page.getByLabelText('Lighting')).toBeVisible();
		expect(page.getByLabelText('Music').elements()).toHaveLength(0);
	});

	it('keeps an answer open beside the refusal when its save is refused, and drops it on Cancel', async () => {
		await setup({ stored: carePlan, onPatch: () => jsonResponse('answers do not match the plan', 400) });

		await button('Change: Music').click();
		await page.getByLabelText('Music').fill('Loud');
		await button('Save').click();

		await expect.element(page.getByText('answers do not match the plan').first()).toBeVisible();
		await expect.element(page.getByLabelText('Music')).toHaveValue('Loud');
		await button('Cancel').click();
		expect(page.getByText('answers do not match the plan').elements()).toHaveLength(0);
	});

	it('keeps what was typed where a colleague answered meanwhile, and offers the saved answer (#4214)', async () => {
		await setup({
			stored: carePlan,
			onPatch: () =>
				jsonResponse({ code: 'CONFLICT', message: 'Changed.', conflicts: ['music'], answers: { music: 'Loud' } }, 409)
		});

		await button('Change: Music').click();
		await page.getByLabelText('Music').fill('Harp');
		await button('Save').click();

		await expect.element(page.getByRole('heading', { name: 'There is a problem' })).toBeVisible();
		await expect.element(page.getByText('Nothing was saved. Save again to replace the saved answers with yours.')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Changed since you opened it: Music' })).toBeVisible();
		await expect.element(page.getByText('Saved now: Loud')).toBeVisible();
		await expect.element(page.getByLabelText('Music', { exact: true })).toHaveValue('Harp');

		await button('Use the saved answer: Music').click();

		await expect.element(page.getByLabelText('Music', { exact: true })).toHaveValue('Loud');
		await expect.element(page.getByLabelText('Music', { exact: true })).toHaveFocus();
	});

	it('keeps the question open while its save is out, so a refusal has somewhere to land (#4214)', async () => {
		const answered = Promise.withResolvers<Response>();
		await setup({ stored: carePlan, onPatch: () => answered.promise });

		await button('Change: Music').click();
		await page.getByLabelText('Music').fill('Harp');
		await button('Save').click();
		await page.getByRole('button', { name: 'Add' }).click();
		answered.resolve(
			jsonResponse({ code: 'CONFLICT', message: 'Changed.', conflicts: ['music'], answers: {} }, 409)
		);

		await expect.element(page.getByText('Saved now: Not answered yet')).toBeVisible();
		await expect.element(page.getByLabelText('Music', { exact: true })).toHaveValue('Harp');
	});

	it('keeps what is being typed when a newer plan lands behind it', async () => {
		await planSetup('care_plan', { stored: carePlan }).section.load();
		const answered = Promise.withResolvers<Response>();
		await setup({ stored: carePlan, onRead: () => answered.promise });

		await button('Change: Music').click();
		await page.getByLabelText('Music').fill('Loud');
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
		answered.resolve(jsonResponse(planOf('care_plan', { answers: { lights: 'Low' } })));
		await settle();

		await expect.element(page.getByText('Low', { exact: true })).toBeVisible();
		await expect.element(page.getByLabelText('Music')).toHaveValue('Loud');
	});

	it('offers to start one, and refuses a failed start beside the button', async () => {
		await setup({ onPost: () => jsonResponse('the Practice has no Care Plan template', 404) });

		await expect.element(page.getByText('The Care Plan is not started yet.')).toBeVisible();
		await button('Start the Care Plan').click();

		await expect.element(page.getByText('the Practice has no Care Plan template')).toBeVisible();
		await expect.element(button('Start the Care Plan')).toBeVisible();
	});

	it('says who started one, from the start itself, until its first save (#2133)', async () => {
		const started = { at: '2026-10-26T15:00:00Z', by: 'Renata Alvarez' };
		await setup({ onPost: () => jsonResponse(planOf('care_plan', { answers: {}, started })) });

		await button('Start the Care Plan').click();

		await expect.element(page.getByText(/Started Oct 26, 2026 by Renata Alvarez\./)).toBeVisible();
		expect(page.getByText(/Last changed/).elements()).toHaveLength(0);
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
	});

	it('names the last save, not the start, once one is saved', async () => {
		await setup({
			stored: planOf('care_plan', {
				started: { at: '2026-10-20T15:00:00Z', by: 'Renata Alvarez' },
				lastEdited: { at: '2026-10-24T15:00:00Z', by: 'Priya Raman' }
			})
		});

		await expect.element(page.getByText(/Last changed Oct 24, 2026 by Priya Raman\./)).toBeVisible();
		expect(page.getByText(/Started/).elements()).toHaveLength(0);
	});

	it('reads again on request where it could not be read', async () => {
		let answer: Response | undefined = jsonResponse('plans are down', 500);
		await setup({ stored: carePlan, onRead: () => answer });
		answer = undefined;

		await button('Could not load the Care Plan').click();

		await expect.element(page.getByRole('heading', { level: 3, name: 'Labor' })).toBeVisible();
	});

	it('offers an erased Client no plan to start (#3000)', async () => {
		await setup(undefined, {
			isClientErased: true,
			erasedBecause: (consequence) => `This Client was erased, so ${consequence}.`
		});

		await expect.element(page.getByText('This Client was erased, so the Care Plan cannot be started.')).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});
});
