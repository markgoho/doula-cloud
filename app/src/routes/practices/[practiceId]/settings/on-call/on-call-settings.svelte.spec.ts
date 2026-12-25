/*
 * #1093's setting: when a Doula goes on call for a birth, and how long
 * she stays on call past the due date. Read and written by an Owner or
 * an Admin. The screen's job is to show the rule the Practice holds, say
 * what changing it does before the press, and send the choice -- the
 * bounds themselves belong to the BFF, which says them in its own words.
 */
// jscpd:ignore-start -- the route-spec imports and mock preamble every settings screen's spec repeats
import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { jsonResponse } from '#lib/testResponse.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { asDoula, fixture, settings } from './page.fixture.js';
import '#lib/styles/app.css';
import { pageState } from '#testing/routePage.js';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

const invalidate = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ invalidate }));

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
// jscpd:ignore-end

const settingsPath = '/api/practices/practice-1/on-call-settings';

const week = () => testPage.getByLabelText('Week of pregnancy', { exact: true });
const grace = () => testPage.getByLabelText('Days on call after the due date', { exact: true });
const changeover = () => testPage.getByLabelText('On call changes over at', { exact: true });
const save = () => testPage.getByRole('button', { name: 'Save' }).click();
const savedStatus = () => testPage.getByRole('status').filter({ hasText: 'On-call rule saved.' });
const savesSent = () => sentRequests(apiFetchWithSession).filter(([path, init]) => path === settingsPath && init?.method === 'PUT');
const pathsFetched = () => apiFetchWithSession.mock.calls.map((call) => String(call[0]));

beforeEach(() => {
	apiFetchWithSession.mockReset();
	invalidate.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

/*
 * A typed value asks the preview after 300ms, and a slow machine can let that
 * pass between a fill and the Save press. A queued answer would go to whichever
 * request asks first, so a test that types and saves answers by path instead.
 */
function answerSaveWith(saved: Response) {
	apiFetchWithSession.mockImplementation(async (path: string, init?: { method?: string }) => {
		if (path.includes('/effect')) {
			return jsonResponse({ stopToday: [], startToday: [], keepOwnStart: [] });
		}
		return init?.method === 'PUT' ? saved : jsonResponse(settings);
	});
}

async function setup(loadResponse: Response = jsonResponse(settings)) {
	apiFetchWithSession.mockResolvedValueOnce(loadResponse);
	await render(Page, {});
}

describe('the on-call rule screen', () => {
	it('opens on the rule the Practice holds', async () => {
		await setup();

		await expect.element(week()).toHaveValue('37');
		await expect.element(grace()).toHaveValue('14');
		expect(apiFetchWithSession).toHaveBeenCalledWith(settingsPath);
	});

	it('asks for whole numbers as text with a numeric keyboard, and says the bounds', async () => {
		await setup();

		await expect.element(week()).toHaveAttribute('type', 'text');
		await expect.element(week()).toHaveAttribute('inputmode', 'numeric');
		await expect.element(grace()).toHaveAttribute('type', 'text');
		await expect.element(grace()).toHaveAttribute('inputmode', 'numeric');
		await expect.element(testPage.getByText('From 20 to 42', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Pick 0 to 42 days', { exact: true })).toBeVisible();
	});

	it('draws a skeleton and no 37 or 14 before the read lands', async () => {
		apiFetchWithSession.mockReturnValueOnce(new Promise(() => {}));
		await render(Page, {});

		await expect.element(testPage.getByRole('heading', { name: 'On-call rule' })).toBeVisible();
		await expect.element(testPage.getByLabelText('Loading the on-call rule')).toBeVisible();
		expect(week().query()).toBeNull();
		expect(grace().query()).toBeNull();
	});

	it('says who last changed the rule, in a time element', async () => {
		await setup();

		await expect.element(testPage.getByText('Last changed by Dee Whitlock,')).toBeVisible();
		const when = testPage.getByText('Last changed by Dee Whitlock,').getByRole('time');
		await expect.element(when).toHaveAttribute('datetime', '2026-11-12T15:02:11Z');
	});

	it('offers every change to the rule beside who last made one', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'See every change' }))
			.toHaveAttribute('href', '/practices/practice-1/activity');
	});

	it('says so when the rule has never changed', async () => {
		await setup(jsonResponse({ ...settings, lastChanged: undefined }));

		await expect
			.element(testPage.getByText("You haven't changed this yet."))
			.toBeVisible();
	});

	it('says what saving does to the births this Practice is carrying, before the press', async () => {
		await setup();

		await expect
			.element(
				testPage.getByText(
					'Saving this moves the on-call days of every birth this Practice is carrying, births on call today included. A birth with its own start keeps that start.'
				)
			)
			.toBeVisible();
	});

	it('asks for no week under the rule that has none', async () => {
		await setup(jsonResponse({ ...settings, startRule: 'attachment_granted' }));

		expect(week().query()).toBeNull();
		await expect.element(grace()).toBeVisible();
	});

	it('draws the week field under the answer it belongs to, and drops it when another is chosen', async () => {
		await setup();
		await expect.element(week()).toBeVisible();

		await testPage.getByLabelText('From the day a Doula takes the birth').click();

		expect(week().query()).toBeNull();
	});

	it('brings the saved message into view when Save sits at the foot of the screen', async () => {
		await testPage.viewport(1280, 480);
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ startRule: 'gestational_week', startWeek: 37, graceDays: 14, changesAt: '08:00' })
		);

		await save();

		await expect.element(savedStatus()).toBeVisible();
		await vi.waitFor(() => {
			const { top, bottom } = savedStatus().element().getBoundingClientRect();
			expect(top).toBeGreaterThanOrEqual(0);
			expect(bottom).toBeLessThanOrEqual(window.innerHeight);
		});
	});

	it('sends the rule a person chose, and says what saved', async () => {
		await setup();
		answerSaveWith(
			jsonResponse({
				startRule: 'gestational_week',
				startWeek: 39,
				graceDays: 10,
				changesAt: '08:00',
				lastChanged: { staffName: 'Dee Whitlock', at: new Date().toISOString() }
			})
		);

		await week().fill('39');
		await grace().fill('10');
		await save();

		await expect
			.element(savedStatus())
			.toHaveTextContent(
				'On-call rule saved. On call now opens at week 39 of pregnancy and runs 10 days past the due date, for every birth without its own start.'
			);
		expect(savesSent()).toEqual([
			[
				settingsPath,
				{
					method: 'PUT',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ startRule: 'gestational_week', startWeek: 39, graceDays: 10, changesAt: '08:00' })
				}
			]
		]);
		await expect.element(testPage.getByRole('button', { name: 'Save' })).toHaveFocus();
		await expect.element(testPage.getByText('just now')).toBeVisible();
	});

	it('saves the time on call changes over, and reads the Practice session again', async () => {
		await setup();
		await expect.element(changeover()).toHaveValue('08:00');
		answerSaveWith(jsonResponse({ ...settings, changesAt: '19:30' }));

		await changeover().fill('19:30');
		await save();

		await expect.element(savedStatus()).toBeVisible();
		await expect.element(changeover()).toHaveValue('19:30');
		expect(savesSent().map(([, init]) => sentJson(init))).toEqual([expect.objectContaining({ changesAt: '19:30' })]);
		expect(invalidate).toHaveBeenCalledExactlyOnceWith('practice:session');
	});

	it('does not read the session again when the changeover did not move', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(settings));

		await save();

		await expect.element(savedStatus()).toBeVisible();
		expect(invalidate).not.toHaveBeenCalled();
	});

	it('says a refused changeover on its field', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ code: 'INVALID_ARGUMENT', message: 'x', details: { changesAt: 'Enter a time, for example 8:00 AM.' } }, 400)
		);

		await changeover().fill('');
		await save();

		await expect.element(testPage.getByRole('link', { name: 'Enter a time, for example 8:00 AM.' })).toHaveAttribute('href', '#on-call-changes-at');
		await expect.element(changeover()).toHaveAttribute('aria-invalid', 'true');
	});

	it('switches to the day a Doula takes the birth, and stops sending a week for it', async () => {
		await setup();
		answerSaveWith(jsonResponse({ ...settings, startRule: 'attachment_granted' }));

		await testPage.getByLabelText('From the day a Doula takes the birth').click();
		await save();

		expect(week().query()).toBeNull();
		await expect
			.element(savedStatus())
			.toHaveTextContent(/opens on the day a Doula takes the birth and runs 14 days/);
	});

	it('says nothing about a save until one lands, and drops it when the next one starts', async () => {
		await setup();
		await expect.element(week()).toHaveValue('37');
		expect(savedStatus().query()).toBeNull();

		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(settings));
		await save();
		await expect.element(savedStatus()).toBeVisible();

		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse(
				{
					code: 'INVALID_ARGUMENT',
					message: 'The on-call rule could not be saved.',
					details: { graceDays: 'Enter a number of days from 0 to 42.' }
				},
				400
			)
		);
		await save();

		await expect.element(testPage.getByText('Enter a number of days from 0 to 42.').first()).toBeVisible();
		expect(savedStatus().query()).toBeNull();
	});

	it('refuses a week and days outside the bounds before anything is sent, with the typed values kept', async () => {
		await setup();
		answerSaveWith(jsonResponse(settings));

		await week().fill('50');
		await grace().fill('43');
		await save();

		await expect.element(testPage.getByRole('link', { name: 'Enter a week from 20 to 42.' })).toHaveAttribute('href', '#on-call-start-week');
		await expect.element(testPage.getByRole('link', { name: 'Enter from 0 to 42 days.' })).toHaveAttribute('href', '#on-call-grace-days');
		await expect.element(week()).toHaveAccessibleDescription(/Enter a week from 20 to 42\./);
		await expect.element(week()).toHaveValue('50');
		await expect.element(grace()).toHaveValue('43');
		expect(savesSent()).toEqual([]);
	});

	it('takes down what the last save said once another rule is typed', async () => {
		await setup();
		answerSaveWith(jsonResponse({ ...settings, startWeek: 39 }));
		await week().fill('39');
		await save();
		await expect.element(savedStatus()).toBeVisible();

		await week().fill('50');

		await expect.element(savedStatus()).not.toBeInTheDocument();
	});

	it('sends the week it holds when an unfit one is left behind the other choice', async () => {
		await setup();
		answerSaveWith(jsonResponse({ ...settings, startRule: 'attachment_granted' }));
		await week().fill('50');
		await testPage.getByRole('radio', { name: 'From the day a Doula takes the birth' }).click();
		await save();

		await expect.element(savedStatus()).toBeVisible();
		const [, sent] = defined(savesSent()[0]);
		expect(sentJson(sent)).toMatchObject({ startRule: 'attachment_granted', startWeek: 37 });
	});

	it('says a rule it could not read, and offers no Save', async () => {
		await setup(jsonResponse('internal error', 500));

		await expect
			.element(testPage.getByRole('alert').filter({ hasText: SERVICE_PROBLEM }))
			.toBeVisible();
		expect(testPage.getByRole('button', { name: 'Save' }).query()).toBeNull();
		expect(week().query()).toBeNull();
	});
});

const effectPath = (startWeek: number, graceDays = 14) =>
	`${settingsPath}/effect?startRule=gestational_week&startWeek=${startWeek}&graceDays=${graceDays}`;

describe('the preview before saving', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('names the births a typed week would take off call today, and the one that keeps its own start', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({
				stopToday: [
					{ engagementId: 'e1', clientName: 'Camille Boyd' },
					{ engagementId: 'e2', clientName: 'Morgan Grier' },
					{ engagementId: 'e3', clientName: 'Casey Estrada' }
				],
				startToday: [],
				keepOwnStart: [{ engagementId: 'e4', clientName: 'Quinn Estrada' }]
			})
		);

		await week().fill('38');

		await expect
			.element(
				testPage.getByText(
					'Saving this takes 3 births off call today: Camille Boyd, Morgan Grier and Casey Estrada.'
				)
			)
			.toBeVisible();
		await expect
			.element(
				testPage.getByText('1 birth keeps the start set on that birth: Quinn Estrada.')
			)
			.toBeVisible();
		expect(pathsFetched()).toContain(effectPath(38));
	});

	it('says when it puts a birth on call, and when it changes none', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({
				stopToday: [],
				startToday: [{ engagementId: 'e1', clientName: 'Tessa Moreau' }],
				keepOwnStart: []
			})
		);
		await week().fill('36');
		await expect
			.element(testPage.getByText('Saving this puts 1 birth on call today: Tessa Moreau.'))
			.toBeVisible();

		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ stopToday: [], startToday: [], keepOwnStart: [] })
		);
		await week().fill('35');
		await expect
			.element(testPage.getByText('Saving this changes no birth on call today.'))
			.toBeVisible();
	});

	it('says every birth with its own start keeps it, by name', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({
				stopToday: [],
				startToday: [],
				keepOwnStart: [
					{ engagementId: 'e1', clientName: 'Quinn Estrada' },
					{ engagementId: 'e2', clientName: 'Casey Estrada' }
				]
			})
		);

		await grace().fill('10');

		await expect
			.element(
				testPage.getByText(
					'2 births keep the start set on each of them: Quinn Estrada and Casey Estrada.'
				)
			)
			.toBeVisible();
	});

	it('asks nothing while a typed value could not be saved, and says nothing until Save', async () => {
		await setup();

		await week().fill('50');
		await new Promise((resolve) => { setTimeout(resolve, 500); });

		expect(pathsFetched()).toEqual([settingsPath]);
		expect(testPage.getByText(/Saving this (takes|changes|puts)/).query()).toBeNull();
	});

	it('asks nothing while the typed rule is the one the Practice holds', async () => {
		await setup();
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		await week().fill('38');
		await week().fill('37');
		await vi.advanceTimersByTimeAsync(500);

		expect(pathsFetched().filter((path) => path.includes('/effect'))).toEqual([]);
	});

	it('says nothing when the preview cannot be read, and Save still works', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse('internal error', 500));

		await week().fill('38');
		await new Promise((resolve) => { setTimeout(resolve, 500); });

		expect(testPage.getByText(/Saving this (takes|changes|puts)/).query()).toBeNull();
		await expect.element(testPage.getByRole('button', { name: 'Save' })).toBeVisible();
	});
});
describe('the page frame', () => {
	it('draws no back link, since the nav already leads to Settings and On call', async () => {
		await setup();

		expect(testPage.getByRole('link', { name: 'Settings' }).query()).toBeNull();
		expect(testPage.getByRole('link', { name: 'On call', exact: true }).query()).toBeNull();
	});
});


describe('a reader who is not an Owner or an Admin', () => {
	it('is told who can change the rule, offered the roster, and never asked for the rule', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asDoula }));
		await render(Page, {});

		await expect
			.element(testPage.getByText('Only a Practice Owner or Admin can change the on-call rule.'))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'See who is on call' }))
			.toHaveAttribute('href', '/practices/practice-1/on-call');
		expect(testPage.getByRole('button', { name: 'Save' }).query()).toBeNull();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});
