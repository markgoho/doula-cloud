/*
 * #1166's setting: the one zone a Practice's calendar-day math happens
 * in. Read and written by an Owner or an Admin, and stated by a person
 * rather than inherited -- the screen's job is to show the zone the
 * Practice actually holds, say what changing it does to work already
 * recorded, and send the choice.
 */
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { defined } from '#testing/defined.js';
import { sentJson } from '#testing/sentRequests.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { asDoula, fixture } from './page.fixture.js';
// The loading Skeleton reserves space with `var(--text-body-size)`, which
// only exists once the tokens are loaded -- the real app loads them in the
// root layout. See FormPage.svelte.spec.ts's identical import.
import '#lib/styles/app.css';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { question } from '#testing/question.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const invalidate = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ invalidate }));

const timezonePath = '/api/practices/practice-1/timezone';

const control = () =>
	question('What timezone does this Practice work in?');
const save = () => testPage.getByRole('button', { name: 'Save' }).click();

beforeEach(() => {
	apiFetchWithSession.mockReset();
	invalidate.mockReset();
});

async function setup(loadResponse: Response) {
	apiFetchWithSession.mockResolvedValueOnce(loadResponse);
	await render(Page, {});
}

describe('the Timezone screen', () => {
	it('draws no back link, since the nav leads to Settings', async () => {
		await setup(jsonResponse({ timezone: 'America/Denver' }));

		expect(testPage.getByRole('link', { name: 'Settings' }).query()).toBeNull();
	});

	it('opens on the zone the Practice holds', async () => {
		await setup(jsonResponse({ timezone: 'America/Denver' }));

		await expect.poll(() => control().value()).toBe('America/Denver');
		expect(apiFetchWithSession).toHaveBeenCalledWith(timezonePath);
	});

	it('shows a stored zone the seven-entry list does not carry, rather than rendering blank', async () => {
		// The failure this prevents is silent: a question whose value matches
		// no option renders empty, and the next save rewrites her zone to
		// whatever happened to be first.
		await setup(jsonResponse({ timezone: 'America/Indiana/Indianapolis' }));

		await expect.poll(() => control().value()).toBe('America/Indiana/Indianapolis');
	});

	it('says what changing the zone does to Visits already recorded, before the press', async () => {
		await setup(jsonResponse({ timezone: 'America/New_York' }));

		await expect
			.element(testPage.getByText(/This also changes the day of Visits you've already recorded/))
			.toBeVisible();
	});

	it('sends the chosen zone and confirms it saved', async () => {
		await setup(jsonResponse({ timezone: 'America/New_York' }));
		await expect.poll(() => control().value()).toBe('America/New_York');

		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ timezone: 'America/Denver' }));
		await control().choose('Mountain time (Denver)');
		await save();

		// #2291: a polite status that names the zone saved and what follows
		// from it, and takes no focus while Save is still on the screen.
		await expect
			.element(testPage.getByRole('status').filter({ hasText: 'Timezone saved.' }))
			.toHaveTextContent(
				'Timezone saved. Visits now fall on the day it is in Mountain time (Denver), including Visits already recorded.'
			);
		await expect.element(testPage.getByRole('button', { name: 'Save' })).toHaveFocus();
		const [path, init] = defined(apiFetchWithSession.mock.calls[1]);
		expect(path).toBe(timezonePath);
		expect(defined(init).method).toBe('PUT');
		expect(sentJson(init)).toEqual({ timezone: 'America/Denver' });
		expect(invalidate).toHaveBeenCalledExactlyOnceWith('practice:session');
	});

	it("shows the BFF's field-level sentence, not its caller-facing summary", async () => {
		// docs/api-design.md section 7 rule 4: `details` is the sentence
		// written for the person and `message` is the one written for the
		// caller. Reading `message` here would put `timezone "X" is not an
		// IANA zone name` beside her control.
		await setup(jsonResponse({ timezone: 'America/New_York' }));
		await expect.poll(() => control().value()).toBe('America/New_York');

		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse(
				{
					code: 'INVALID_ARGUMENT',
					message: 'timezone "Nowhere/Atlantis" is not an IANA zone name',
					details: { timezone: 'Enter a timezone from the IANA database, such as America/New_York' }
				},
				400
			)
		);
		await control().choose('Mountain time (Denver)');
		await save();

		// In the summary at the top, as a link to the control it is about.
		await expect
			.element(
				testPage.getByRole('link', {
					name: 'Enter a timezone from the IANA database, such as America/New_York'
				})
			)
			.toBeVisible();
		await expect
			.element(testPage.getByText('timezone "Nowhere/Atlantis" is not an IANA zone name'))
			.not.toBeInTheDocument();
	});

	it('refuses a save with nothing chosen, and sends nothing', async () => {
		await setup(jsonResponse({ timezone: '' }));
		await expect.element(control().group).toBeVisible();

		await save();

		await expect
			.element(testPage.getByRole('link', { name: 'Choose the timezone this Practice works in' }))
			.toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
	});

	it('reports a read that failed rather than showing an empty control with no explanation', async () => {
		await setup(jsonResponse('internal error', 500));

		await expect.element(testPage.getByText(SERVICE_PROBLEM)).toBeVisible();
	});

	// A failed read is not "no zone": the form, with its empty select and
	// a Save that would write whatever came first, is not drawn at all.
	it('draws a failed read as the page failing, with no control and no Save', async () => {
		await setup(jsonResponse('internal error', 500));

		await expect.element(testPage.getByRole('alert')).toHaveTextContent(SERVICE_PROBLEM);
		expect(control().group.query()).toBeNull();
		expect(testPage.getByRole('button', { name: 'Save' }).query()).toBeNull();
	});

	it('offers an Owner the editable field and a Save button', async () => {
		await setup(jsonResponse({ timezone: 'America/Denver' }));

		await expect.poll(() => control().value()).toBe('America/Denver');
		await expect.element(testPage.getByRole('button', { name: 'Save' })).toBeVisible();
	});
});

/*
 * #1441: every Staff reads the zone (#1280 widened the GET so
 * `InvoiceSection` could), but only an Owner or Admin can state it. The
 * screen shows anyone else the zone as a fact, with no control that
 * exists only to be refused.
 */
describe('the Timezone screen, as a Doula', () => {
	beforeEach(() => {
		Object.assign(pageState, toPageState({ ...fixture, ...asDoula }));
		return () => {
			Object.assign(pageState, toPageState(fixture));
		};
	});

	it('shows the zone the Practice holds, read-only, with no Save button and no error', async () => {
		await setup(jsonResponse({ timezone: 'America/Denver' }));

		await expect.element(testPage.getByText('Mountain time (Denver)')).toBeVisible();
		await expect
			.element(testPage.getByText('Only a Practice Owner or Admin can change the timezone.'))
			.toBeVisible();
		await expect.element(control().group).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('button', { name: 'Save' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('alert')).not.toBeInTheDocument();
	});

	it('says the zone is loading, rather than showing an empty row, until the read answers', async () => {
		apiFetchWithSession.mockReturnValueOnce(new Promise(() => {}));
		await render(Page, {});

		await expect
			.element(testPage.getByRole('status', { name: 'Loading the timezone' }))
			.toBeVisible();
	});

	it('shows a stored zone outside the seven-entry list by its common name (#2023)', async () => {
		await setup(jsonResponse({ timezone: 'America/Indiana/Indianapolis' }));

		await expect.element(testPage.getByText('Eastern time (Indianapolis)')).toBeVisible();
	});
});
