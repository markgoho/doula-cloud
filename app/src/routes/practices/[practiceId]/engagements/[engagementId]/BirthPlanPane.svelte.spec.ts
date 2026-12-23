import { page } from 'vitest/browser';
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
import BirthPlanPaneComponent from './BirthPlanPane.svelte';
import type { Properties } from './BirthPlanPane.types.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const BirthPlanPane = componentOf<Properties>(BirthPlanPaneComponent);
const birthPlan = planOf('birth_plan');

async function setup(options?: PlanSetup, properties: Partial<Properties> = {}) {
	await page.viewport(1280, 900);
	const set = planSetup('birth_plan', options);
	await set.section.load();
	const drawn: Properties = {
		section: set.section,
		reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
		clientName: 'Millie Boyd',
		timeZone: 'America/New_York',
		kind: 'birth',
		offersBirthPlan: true,
		offersBirthPlanToStart: true,
		isClientErased: false,
		erasedBecause: () => {},
		savedMessage: '',
		loadFailure,
		...properties
	};
	const screen = await render(BirthPlanPane, drawn);
	return { ...set, screen, drawn };
}

const button = (name: string) => page.getByRole('button', { name, exact: true });
const change = () => button('Change the Birth Plan');

beforeEach(() => {
	apiFetchWithSession.mockReset();
	noteWrite('/api/practices/practice-1/between-cases');
});

describe('the Birth Plan pane', () => {
	it('shows how far it is answered, and no editor until asked', async () => {
		await setup({ stored: birthPlan });

		await expect.element(page.getByText('1 of 2 questions answered')).toBeVisible();
		expect(page.getByLabelText('Music').elements()).toHaveLength(0);
		await expect.element(change()).toBeVisible();
	});

	it('folds it into its parts, each opening to its answers and the questions left (#3029)', async () => {
		await setup({ stored: birthPlan });

		await expect.element(page.getByText('1 of 2 answered')).toBeVisible();
		await expect.element(page.getByText('Quiet', { exact: true })).not.toBeVisible();
		await page.getByText('Labor', { exact: true }).click();

		await expect.element(page.getByText('Quiet', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Not answered: Lighting')).toBeVisible();
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
	});

	it.each([
		['not read', {}, 'Millie Boyd has not read it yet'],
		['read', { clientAcknowledgedAt: '2026-10-03T15:00:00Z' }, 'Millie Boyd read it on Oct 3, 2026']
	])("says by the Client's name that it is %s", async (_name, overrides, words) => {
		await setup({ stored: planOf('birth_plan', overrides) });

		await expect.element(page.getByText(words)).toBeVisible();
	});

	it('links to its own page, for printing it for the hospital (#280)', async () => {
		await setup({ stored: birthPlan });

		await expect
			.element(page.getByRole('link', { name: 'Print or save as a PDF' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1/birth-plan');
	});

	it('says one the Client is not shown is not shown, with no hospital print', async () => {
		await setup({ stored: birthPlan }, { offersBirthPlan: false });

		await expect.element(page.getByText('Not shown to Millie Boyd')).toBeVisible();
		await expect.element(page.getByText('1 of 2 answered')).toBeVisible();
		expect(page.getByRole('link', { name: 'Print or save as a PDF' }).elements()).toHaveLength(0);
	});

	it('offers to start one while the birth is still expected', async () => {
		await setup();

		await expect.element(page.getByText('The Birth Plan is not started yet.')).toBeVisible();
		await expect.element(button('Start the Birth Plan')).toBeVisible();
	});

	it.each([
		['postpartum', 'No Birth Plan. This is postpartum care.'],
		['birth', 'No Birth Plan. The birth outcome is recorded.']
	])('offers none where %s care no longer takes one', async (kind, words) => {
		await setup(undefined, { kind, offersBirthPlanToStart: false });

		await expect.element(page.getByText(words)).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('offers an erased Client no plan to start (#3000)', async () => {
		await setup(undefined, {
			isClientErased: true,
			erasedBecause: (consequence) => `This Client was erased, so ${consequence}.`
		});

		await expect.element(page.getByText('This Client was erased, so the Birth Plan cannot be started.')).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('starts one at its questions', async () => {
		await setup({ onPost: () => jsonResponse(planOf('birth_plan', { answers: {} })) });

		await button('Start the Birth Plan').click();

		await expect.element(page.getByRole('heading', { level: 3, name: 'Change the Birth Plan' })).toHaveFocus();
		// #2106: the Plan's own groups sit one level under the form's heading.
		await expect.element(page.getByRole('heading', { level: 4, name: 'Labor' })).toBeVisible();
		await expect.element(page.getByLabelText('Music')).toHaveValue('');
	});

	it('says why a start was refused', async () => {
		const refusal = "A Birth Plan can't be started now: the birth outcome is recorded.";
		await setup({ onPost: () => jsonResponse({ code: 'conflict', message: refusal }, 409) });

		await button('Start the Birth Plan').click();

		await expect.element(page.getByText(refusal)).toBeVisible();
	});

	it('reads again on request where it could not be read', async () => {
		let answer: Response | undefined = jsonResponse('plans are down', 500);
		await setup({ stored: birthPlan, onRead: () => answer });
		answer = undefined;

		await button('Could not load the Birth Plan').click();

		await expect.element(page.getByText('1 of 2 questions answered')).toBeVisible();
	});

	it('puts the facts back on Cancel, with focus on its opener (#2103)', async () => {
		await setup({ stored: birthPlan });

		await change().click();
		await page.getByLabelText('Lighting').fill('Low');
		await button('Cancel').click();

		await expect.element(page.getByText('1 of 2 questions answered')).toBeVisible();
		await expect.element(change()).toHaveFocus();
		await change().click();
		await expect.element(page.getByLabelText('Lighting')).toHaveValue('');
	});

	it('keeps what was typed when its markup is drawn again', async () => {
		const { screen, drawn } = await setup({ stored: birthPlan });
		await change().click();
		await page.getByLabelText('Lighting').fill('Low');

		await screen.unmount();
		await render(BirthPlanPane, drawn);

		await expect.element(page.getByLabelText('Lighting')).toHaveValue('Low');
	});

	it('keeps what was typed and links each question a colleague answered meanwhile (#4191)', async () => {
		const stored = planOf('birth_plan', {
			fields: [
				{ id: 'music', type: 'short_text', label: 'Music', order: 0 },
				{ id: 'who', type: 'multi_select', label: 'Who', order: 1, options: ['Partner', 'Mother'] }
			],
			answers: { music: 'Quiet' }
		});
		const theirs = { music: 'Loud', who: ['Mother'] };
		await setup({
			stored,
			onPatch: () => jsonResponse({ code: 'CONFLICT', message: 'Changed.', conflicts: ['music', 'who'], answers: theirs }, 409)
		});

		await change().click();
		await page.getByLabelText('Music', { exact: true }).fill('Harp');
		await page.getByLabelText('Partner').click();
		await button('Save Birth Plan').click();

		await expect.element(page.getByRole('heading', { name: 'There is a problem' })).toBeVisible();
		await expect.element(page.getByText('Nothing was saved. Save again to replace the saved answers with yours.')).toBeVisible();
		await expect.element(page.getByText('Saved now: Loud')).toBeVisible();
		await expect.element(page.getByText('Saved now: Mother')).toBeVisible();
		await expect.element(page.getByLabelText('Music', { exact: true })).toHaveValue('Harp');
		await expect.element(page.getByLabelText('Partner')).toBeChecked();
		await page.getByRole('link', { name: 'Changed since you opened it: Music' }).click();
		await expect.element(page.getByLabelText('Music', { exact: true })).toHaveFocus();
		await page.getByRole('link', { name: 'Changed since you opened it: Who' }).click();
		await expect.element(page.getByLabelText('Partner')).toHaveFocus();
		await button('Use the saved answer: Music').click();
		await expect.element(page.getByLabelText('Music', { exact: true })).toHaveValue('Loud');
		await expect.element(page.getByLabelText('Music', { exact: true })).toHaveFocus();
		await expect.element(page.getByLabelText('Partner')).toBeChecked();
	});

	it('keeps the form and what was typed beside the refusal when a save is refused', async () => {
		await setup({ stored: birthPlan, onPatch: () => jsonResponse('answers do not match the plan', 400) });

		await change().click();
		await page.getByLabelText('Lighting').fill('Low');
		await button('Save Birth Plan').click();

		await expect.element(page.getByText('answers do not match the plan')).toBeVisible();
		await expect.element(page.getByLabelText('Lighting')).toHaveValue('Low');
	});
});
