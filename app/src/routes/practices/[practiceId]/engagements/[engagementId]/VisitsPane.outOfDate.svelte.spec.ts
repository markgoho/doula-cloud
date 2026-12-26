import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { noteWrite } from '#lib/heldReads.svelte.js';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { componentOf } from '#testing/componentOf.js';
import { loadFailure } from '#testing/sectionPane.js';
import { visitOf, visitsPath, visitsSetup, type VisitsSetup } from '#testing/visitsSection.js';
import { session } from './page.fixture.js';
import VisitsPaneComponent from './VisitsPane.svelte';
import type { Properties } from './VisitsPane.types.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const VisitsPane = componentOf<Properties>(VisitsPaneComponent);

const item = { itemId: 'item-1', text: 'Night feeds', addedBy: 'Priya Raman', addedByStaffId: 'staff-1', addedAt: '2026-12-17T15:00:00Z' };
const coming = visitOf('coming', { scheduledAt: '2026-12-22T18:00:00Z', takesListItems: true, listItems: [item] });

const doulas = [
	{ staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', employmentType: 'employee' as const, nameable: true },
	{ staffId: 'staff-2', name: 'Jordan Reyes', employmentType: 'employee' as const, nameable: true }
];

const oneToCome: VisitsSetup['first'] = { upcoming: [coming] };

async function setup(first = oneToCome, isDownAtFirst = false) {
	let isDown = isDownAtFirst;
	const { section, facts } = visitsSetup({ first, answer: (_path, init) => (isDown && !init?.method ? jsonResponse('down', 500) : undefined) });
	await page.viewport(1280, 900);
	await render(VisitsPane, {
		section,
		session: { ...session, staffId: 'staff-1', roles: ['owner', 'doula'] },
		reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
		doulas,
		clientName: 'Millie Boyd',
		onBirth: [],
		rosterError: '',
		isClientErased: false,
		isCareEnded: false,
		missingLengths: [],
		erasedBecause: () => '',
		loadFailure
	});
	await section.load();
	return {
		section,
		facts,
		goDown: () => {
			isDown = true;
		},
		answerAgain: () => {
			isDown = false;
		}
	};
}

const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const notice = () => page.getByText("The Visits may be out of date. They couldn't be refreshed.");
const ACTS = [/^Add a Visit/, /the Visit( on| not)/, /^Reassign/, /^Add to the list/, /^(Change|Remove|Mark done): /];

async function expectNoAct() {
	await expect.element(notice()).toBeVisible();
	await expect.element(button('Try again')).toBeVisible();
	for (const name of ACTS) expect(button(name).elements()).toHaveLength(0);
	expect(page.getByRole('button', { name: "Couldn't load the Visits" }).elements()).toHaveLength(0);
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	noteWrite(`${visitsPath}/between-cases`);
});

describe('the Visits pane after a write whose re-read fails (#4030)', () => {
	it('keeps the rows, says the save went through, and offers no act', async () => {
		const { goDown } = await setup();
		await expect.element(button(/^Reassign/)).toBeVisible();

		await button(/^Change the Visit/).click();
		await page.getByLabelText('Notes', { exact: true }).fill('Met at the clinic.');
		goDown();
		await button('Save changes').click();

		await expect.element(page.getByRole('status').filter({ hasText: /Visit saved/ })).toBeVisible();
		await expect.element(page.getByText('Night feeds')).toBeVisible();
		await expectNoAct();
	});

	it('claims neither an empty list nor an unscheduled one', async () => {
		const { facts, goDown } = await setup({});

		goDown();
		await facts.changed('visitAdded');

		await expectNoAct();
		expect(page.getByText('No Visits yet.').elements()).toHaveLength(0);
		expect(page.getByText('No Visit scheduled.').elements()).toHaveLength(0);
	});

	it('draws no empty list for the next Visit, which nothing can be added to', async () => {
		const { section, goDown } = await setup({ upcoming: [{ ...coming, listItems: [] }] });
		await expect.element(button('Add to the list')).toBeVisible();

		goDown();
		await section.load();

		await expectNoAct();
		expect(page.getByRole('heading', { name: 'To go over' }).elements()).toHaveLength(0);
	});

	it('brings the acts back once a retry reads the Visits', async () => {
		const { section, goDown, answerAgain } = await setup();
		goDown();
		await section.load();
		await expectNoAct();

		await button('Try again').click();
		await expect.element(notice()).toBeVisible();
		answerAgain();
		await button('Try again').click();

		await expect.element(button(/^Reassign/)).toBeVisible();
		await expect.element(button('Add to the list')).toBeVisible();
		expect(notice().elements()).toHaveLength(0);
	});
});

describe('the Visits pane whose first read fails', () => {
	it('says the Visits could not be loaded, and reads them once more on request', async () => {
		const { answerAgain } = await setup(undefined, true);
		answerAgain();

		await button("Couldn't load the Visits").click();

		await expect.element(button(/^Reassign/)).toBeVisible();
		expect(notice().elements()).toHaveLength(0);
	});
});
