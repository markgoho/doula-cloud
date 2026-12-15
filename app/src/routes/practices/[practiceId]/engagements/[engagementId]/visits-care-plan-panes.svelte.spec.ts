/*
 * The Visits pane and the Care Plan pane, rendered on their own (#2755, item
 * 18's refused saves, 20a and 20b's saved words, item 2's "Coming up" from the
 * read's `upcoming`, item 14's acts in the entry's left column).
 */
import { createRawSnippet } from 'svelte';
import { page as testPage, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import { PaginatedList } from '#lib/paginatedList.svelte.js';
import { SectionState } from '#lib/sectionState.svelte.js';
import { RefusalError } from '#lib/formErrors.js';
import type { Visit } from '#lib/engagementDetail.js';
import type { Field } from '#lib/planInstance.js';
import type { VisitAssignee } from '#lib/staff.js';
import '#lib/styles/app.css';
import VisitsPane from './VisitsPane.svelte';
import CarePlanPane from './CarePlanPane.svelte';
// jscpd:ignore-start -- the sibling Engagement specs' mock preamble: vi.mock is hoisted per file, so each spec writes its own
import { toPageState } from '../../../../routeFixture.js';
import { fixture, session } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({
	apiFetchWithSession,
	apiBaseURL: () => ''
}));

if (!customElements.get('center-l')) registerLayoutPrimitives();
// jscpd:ignore-end

const visit = (visitId: string, overrides: Partial<Visit> = {}): Visit => ({
	visitId,
	staffId: 'staff-1',
	staffName: 'Anne-Marie Ochieng-Whitfield',
	createdAt: '2026-08-05T00:00:00Z',
	type: 'prenatal',
	isOffEngagement: false,
	...overrides
});

const coming = visit('coming', { scheduledAt: '2026-12-22T18:00:00Z', notes: 'Bring the birth ball.' });
const unscheduled = visit('unscheduled', { staffName: 'Jordan Reyes', staffId: 'staff-2' });
const earlier = visit('earlier', { scheduledAt: '2026-11-02T15:00:00Z', notes: 'Walked through the plan.' });
const earliestNoNotes = visit('earliest', { scheduledAt: '2026-10-02T15:00:00Z' });

const failure = createRawSnippet((what: () => string) => ({
	render: () => `<p>We could not load ${what()}.</p>`
}));

async function renderVisits(
	options: {
		upcoming?: Visit[];
		items?: Visit[];
		hasMore?: boolean;
		loadPage?: () => Promise<{ items: Visit[]; hasMore: boolean }>;
		doulas?: VisitAssignee[];
	} = {}
) {
	await testPage.viewport(1280, 900);
	const visits = new PaginatedList<Visit>({
		first: { items: options.items ?? [earlier], hasMore: options.hasMore ?? false },
		loadPage: options.loadPage ?? (() => Promise.resolve({ items: [], hasMore: false })),
		failureMessage: 'We could not load more Visits.'
	});
	const visitsLoad = new SectionState<void>(undefined);
	await visitsLoad.load(() => Promise.resolve(), '');
	const calls = {
		loadVisits: vi.fn(() => Promise.resolve()),
		loadOnCall: vi.fn(() => Promise.resolve()),
		loadActivity: vi.fn(() => Promise.resolve()),
		refreshWhoIsOn: vi.fn(() => Promise.resolve()),
		refreshStatusAfterScheduling: vi.fn(() => Promise.resolve())
	};
	await render(VisitsPane, {
		session: { ...session, roles: ['owner', 'doula'], timezone: 'America/New_York' },
		reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
		visits,
		upcoming: options.upcoming ?? [],
		visitsLoad,
		lastVisit: undefined,
		doulas: options.doulas,
		rosterError: '',
		isClientErased: false,
		erasedBecause: () => '',
		loadFailure: failure,
		...calls
	});
	return { visits, ...calls };
}

const twoDoulas: VisitAssignee[] = [
	{ staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', employmentType: 'employee', nameable: true },
	{ staffId: 'staff-2', name: 'Jordan Reyes', employmentType: 'employee', nameable: true }
];

const refuse = (status: number, message: string, details?: Record<string, string>) =>
	Promise.resolve(jsonResponse({ code: status === 403 ? 'PERMISSION_DENIED' : 'INVALID_ARGUMENT', message, details }, status));

async function changeAndSave(label: string, value: string) {
	await testPage.getByRole('button', { name: 'Change' }).click();
	await testPage.getByLabelText(label, { exact: true }).fill(value);
	await testPage.getByRole('button', { name: 'Save changes' }).click();
}

async function addVisitAt(scheduledAt: string) {
	await testPage.getByRole('button', { name: 'Add a Visit' }).first().click();
	await testPage.getByLabelText('Scheduled date and time (optional)').fill(scheduledAt);
	await testPage.getByRole('button', { name: 'Save Visit' }).click();
}

async function reassignToJordan() {
	await testPage.getByRole('button', { name: 'Reassign' }).click();
	await testPage.getByLabelText('Who takes this Visit instead?').selectOptions('Jordan Reyes');
	await testPage.getByRole('button', { name: 'Reassign the Visit' }).click();
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

describe('Visits: Coming up and Earlier from the read', () => {
	it('draws Coming up from `upcoming` and the Earlier run from the paged items', async () => {
		await renderVisits({ upcoming: [coming, unscheduled], items: [earlier] });

		const comingHeading = testPage.getByRole('heading', { name: 'Coming up', level: 3 });
		await expect.element(comingHeading).toBeVisible();
		await expect.element(testPage.getByText('Bring the birth ball.')).toBeVisible();
		await expect.element(testPage.getByText('Walked through the plan.')).toBeVisible();
		expect(testPage.getByText('No Visit scheduled.').elements()).toHaveLength(0);
		const entries = testPage.getByRole('listitem').elements();
		expect(entries.map((entry) => entry.textContent)).toEqual([
			expect.stringContaining('Tue Dec 22'),
			expect.stringContaining('Jordan Reyes'),
			expect.stringContaining('Mon Nov 2')
		]);
	});

	it('says no Visit is scheduled when `upcoming` is empty and the Earlier run is not', async () => {
		await renderVisits({ upcoming: [], items: [earlier] });

		await expect.element(testPage.getByText('No Visit scheduled.')).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Earlier', level: 3 })).toBeVisible();
	});

	it('pages the Earlier run, leaving Coming up as it was, and focuses the first entry it brought', async () => {
		const older = visit('older', { scheduledAt: '2026-09-01T15:00:00Z', notes: 'The first meeting.' });
		await renderVisits({
			upcoming: [coming],
			items: [earlier],
			hasMore: true,
			loadPage: () => Promise.resolve({ items: [older], hasMore: false })
		});

		await testPage.getByRole('button', { name: 'Show earlier Visits' }).click();

		await expect.element(testPage.getByText('The first meeting.')).toBeVisible();
		await expect.element(testPage.getByText('Bring the birth ball.')).toBeVisible();
		await expect.poll(() => document.activeElement?.id).toBe('visit-older');
	});
});

describe('Visits: the acts in the entry', () => {
	it("describes each act by the Visit's day, in the entry's left column", async () => {
		await renderVisits({ upcoming: [coming, unscheduled], items: [], doulas: twoDoulas });

		const write = testPage.getByRole('button', { name: 'Write notes' });
		await expect.element(write).toHaveAccessibleDescription('Not yet scheduled');
		const change = testPage.getByRole('button', { name: 'Change' });
		await expect.element(change).toHaveAccessibleDescription(/Tue Dec 22, 1:00pm/);
		await expect
			.element(testPage.getByRole('button', { name: 'Reassign' }).first())
			.toHaveAccessibleDescription(/Tue Dec 22, 1:00pm/);
		const entry = change.element().closest('li')!;
		const facts = entry.querySelector('.facts')!;
		expect(facts.contains(change.element())).toBe(true);
		expect(entry.querySelector('.body')!.contains(change.element())).toBe(false);
	});

	it('draws no act in an entry whose form is open, and returns focus to Change on Cancel', async () => {
		await renderVisits({ upcoming: [coming], items: [] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		await expect.element(testPage.getByLabelText('Notes')).toHaveFocus();
		expect(testPage.getByRole('button', { name: /^Change/ }).elements()).toHaveLength(0);
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(testPage.getByRole('button', { name: 'Change' })).toHaveFocus();
	});

	it("puts focus in the notes of an earlier Visit's Write notes", async () => {
		await renderVisits({ upcoming: [], items: [earliestNoNotes] });

		await testPage.getByRole('button', { name: 'Write notes' }).click();
		await expect.element(testPage.getByLabelText('Notes')).toHaveFocus();
	});

	it("puts focus in the notes of an upcoming Visit's Write notes", async () => {
		await renderVisits({ upcoming: [unscheduled], items: [] });

		await testPage.getByRole('button', { name: 'Write notes' }).click();
		await expect.element(testPage.getByLabelText('Notes')).toHaveFocus();
	});

	it('names the Visit in each act, beginning with its visible word', async () => {
		await renderVisits({ upcoming: [coming, unscheduled], items: [], doulas: twoDoulas });

		await expect
			.element(testPage.getByRole('button', { name: 'Write notes on the Visit not yet scheduled', exact: true }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Change the Visit on Tue Dec 22, 1:00pm', exact: true }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Reassign the Visit on Tue Dec 22, 1:00pm', exact: true }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Reassign the Visit not yet scheduled', exact: true }))
			.toBeVisible();
	});
});

describe('Visits: what a save says (20a)', () => {
	it('says the day and time of a Visit saved with a new note', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({}));
		await renderVisits({ upcoming: [coming], items: [] });

		await changeAndSave('Notes', 'Bring the ball and the playlist.');

		const saved = testPage.getByText('Visit saved: Tue Dec 22, 1:00pm.');
		await expect.element(saved).toBeVisible();
		await expect.element(saved).toHaveFocus();
	});

	it('says "Not yet scheduled" when the save cleared the day', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({}));
		await renderVisits({ upcoming: [coming], items: [] });

		await changeAndSave('Scheduled date and time', '');

		await expect.element(testPage.getByText('Visit saved. Not yet scheduled.')).toHaveFocus();
	});
});

describe('Visits: a refused save keeps what was typed and names the field (item 18)', () => {
	it('lists each field the BFF named in the form’s order, keeps the typed values, and focuses the summary', async () => {
		apiFetchWithSession.mockImplementation(() =>
			refuse(400, 'Check what you entered.', {
				scheduledAt: 'Enter a date that is not in the past',
				staffId: 'Select who this Visit is for'
			})
		);
		await renderVisits({ upcoming: [], items: [], doulas: twoDoulas });

		await testPage.getByRole('button', { name: 'Add a Visit' }).first().click();
		await testPage.getByLabelText('Who is this Visit for?').selectOptions('Jordan Reyes');
		await testPage.getByLabelText('Scheduled date and time (optional)').fill('2020-01-02T09:00');
		await testPage.getByRole('button', { name: 'Save Visit' }).click();

		const summary = testPage.getByRole('alert').first();
		await expect.element(summary).toHaveTextContent('There is a problem');
		await expect
			.poll(() => document.activeElement?.contains(testPage.getByText('There is a problem').element()))
			.toBe(true);
		const lines = testPage.getByRole('link').elements().map((link) => link.textContent.trim());
		expect(lines).toEqual(['Select who this Visit is for', 'Enter a date that is not in the past']);		expect(testPage.getByText('Check what you entered.').elements()).toHaveLength(0);
		await expect.element(testPage.getByLabelText('Scheduled date and time (optional)')).toHaveValue('2020-01-02T09:00');
		await expect.element(testPage.getByLabelText('Who is this Visit for?')).toHaveValue('staff-2');
		await expect.element(testPage.getByText('Enter a date that is not in the past').last()).toBeVisible();
	});

	it("puts the BFF's own message in the summary, linked to the first field, when it names none", async () => {
		apiFetchWithSession.mockImplementation(() => refuse(400, 'That Visit cannot be added.'));
		await renderVisits({ upcoming: [], items: [] });

		await addVisitAt('2027-01-02T09:00');

		const link = testPage.getByRole('link', { name: 'That Visit cannot be added.' });
		await expect.element(link).toHaveAttribute('href', '#new-visit-scheduled-at');
		await expect.element(testPage.getByLabelText('Scheduled date and time (optional)')).toHaveValue('2027-01-02T09:00');
	});

	it('shows a 403 as one focused error Notice above the Buttons, with the form open and what was typed kept', async () => {
		apiFetchWithSession.mockImplementation(() => refuse(403, 'Only the Owner can add a Visit for someone else.'));
		await renderVisits({ upcoming: [], items: [] });

		await addVisitAt('2027-01-02T09:00');

		const notice = testPage.getByText('Only the Owner can add a Visit for someone else.');
		await expect.element(notice).toHaveFocus();
		expect(testPage.getByText('There is a problem').elements()).toHaveLength(0);
		await expect.element(testPage.getByLabelText('Scheduled date and time (optional)')).toHaveValue('2027-01-02T09:00');
		await expect.element(testPage.getByRole('button', { name: 'Save Visit' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		expect(testPage.getByText('Only the Owner can add a Visit for someone else.').elements()).toHaveLength(0);
	});

	it('records a Visit start time and duration, sending only what changed', async () => {
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse({})));
		const { loadVisits } = await renderVisits({ upcoming: [coming], items: [] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		await testPage.getByLabelText('Started at').fill('2027-03-15T10:30');
		await testPage.getByLabelText('How long it lasted').fill('45');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await vi.waitFor(() => expect(loadVisits).toHaveBeenCalled());
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
		const [url, init] = apiFetchWithSession.mock.calls[0]!;
		expect(url).toBe('/api/practices/practice-1/engagements/engagement-1/visits/coming/timing');
		expect(JSON.parse(init.body)).toEqual({ startedAt: '2027-03-15T14:30:00.000Z', durationMinutes: 45 });
	});

	it('shows a recorded start and duration, and clears the duration when emptied', async () => {
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse({})));
		await renderVisits({ upcoming: [{ ...coming, startedAt: '2027-03-15T14:30:00Z', durationMinutes: 1 }], items: [] });
		await expect.element(testPage.getByText(/^Started .*, 1 minute$/)).toBeVisible();

		await testPage.getByRole('button', { name: 'Change' }).click();
		await testPage.getByLabelText('How long it lasted').fill('');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(1));
		expect(apiFetchWithSession.mock.calls[0]![1].body).toBe('{"durationMinutes":null}');
	});

	it('refuses a duration that is not whole minutes from 1 to 1440 without sending it', async () => {
		await renderVisits({ upcoming: [coming], items: [] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		await testPage.getByLabelText('How long it lasted').fill('half an hour');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await expect
			.element(testPage.getByRole('link', { name: 'Enter the minutes as a whole number from 1 to 1440' }))
			.toHaveAttribute('href', '#change-visit-duration-coming');
		await expect.element(testPage.getByLabelText('How long it lasted')).toHaveValue('half an hour');
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('names a notes field the BFF refused on a change, and keeps the typed note', async () => {
		apiFetchWithSession.mockImplementation(() => refuse(400, 'Check what you entered.', { notes: 'Notes are too long' }));
		await renderVisits({ upcoming: [coming], items: [] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		await testPage.getByLabelText('Notes').fill('A very long note');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await expect
			.element(testPage.getByRole('link', { name: 'Notes are too long' }))
			.toHaveAttribute('href', `#change-visit-notes-coming`);
		await expect.element(testPage.getByLabelText('Notes')).toHaveValue('A very long note');
	});

	it('shows a 403 on a change and on a reassign as a focused Notice', async () => {
		apiFetchWithSession.mockImplementation(() => refuse(403, 'You cannot change this Visit.'));
		await renderVisits({ upcoming: [coming], items: [], doulas: twoDoulas });

		await testPage.getByRole('button', { name: 'Change' }).click();
		await testPage.getByLabelText('Notes').fill('Typed');
		await testPage.getByRole('button', { name: 'Save changes' }).click();
		await expect.element(testPage.getByText('You cannot change this Visit.')).toHaveFocus();
		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await reassignToJordan();
		await expect.element(testPage.getByText('You cannot change this Visit.')).toHaveFocus();
		await expect.element(testPage.getByLabelText('Who takes this Visit instead?')).toHaveValue('staff-2');
	});

	it('names the Doula question when a reassign is refused for it', async () => {
		apiFetchWithSession.mockImplementation(() =>
			refuse(400, 'Check what you entered.', { staffId: 'Jordan Reyes has not accepted an Offer here' })
		);
		await renderVisits({ upcoming: [coming], items: [], doulas: twoDoulas });

		await reassignToJordan();

		await expect
			.element(testPage.getByRole('link', { name: 'Jordan Reyes has not accepted an Offer here' }))
			.toHaveAttribute('href', '#reassign-visit-staff-coming');
	});

	it('says the connection is the problem when the request never reached the BFF', async () => {
		apiFetchWithSession.mockRejectedValue(new TypeError('Failed to fetch'));
		await renderVisits({ upcoming: [], items: [] });

		await testPage.getByRole('button', { name: 'Add a Visit' }).first().click();
		await testPage.getByRole('button', { name: 'Save Visit' }).click();

		await expect.element(testPage.getByRole('link', { name: /Check your connection/ })).toBeVisible();
	});
});

const planFields: Field[] = [
	{ id: 'labor', type: 'section_header', label: 'Labor', order: 0 },
	{ id: 'music', type: 'short_text', label: 'Music', order: 1 },
	{ id: 'lights', type: 'short_text', label: 'Lighting', order: 2 }
];

type SaveResult = boolean | RefusalError;

async function renderCarePlan(onSaveAnswer: () => Promise<SaveResult>, error = '') {
	await testPage.viewport(1280, 900);
	const onDismiss = vi.fn();
	await render(CarePlanPane, {
		instance: {
			engagementId: 'engagement-1',
			planType: 'care_plan',
			fields: planFields,
			answers: { music: 'Quiet' }
		},
		isLoaded: true,
		isLoadFailed: false,
		error,
		isBusy: false,
		clientName: 'Millie Boyd',
		timeZone: 'America/New_York',
		isClientErased: false,
		erasedBecause: () => '',
		loadFailure: failure,
		onRetry: vi.fn(),
		onStart: vi.fn(),
		onSaveAnswer,
		onDismiss
	});
	return { onDismiss };
}

describe('Care Plan: what a saved answer says (20b)', () => {
	it('shows a visible, focused "Saved." under the saved row until another row is opened', async () => {
		await renderCarePlan(() => Promise.resolve(true));

		await testPage.getByRole('button', { name: 'Add' }).click();
		await testPage.getByLabelText('Lighting').fill('Low');
		await testPage.getByRole('button', { name: 'Save' }).click();

		const saved = testPage.getByText('Saved.', { exact: true });
		await expect.element(saved).toBeVisible();
		await expect.element(saved).toHaveFocus();
		const row = saved.element().closest('li')!;
		expect(row.textContent).toContain('Lighting');

		await testPage.getByRole('button', { name: 'Change: Music' }).click();
		expect(testPage.getByText('Saved.', { exact: true }).elements()).toHaveLength(0);
	});
});

describe('Care Plan: a refused save keeps what was typed and names the field (item 18)', () => {
	it('lists each field the BFF named in a summary, marks the question, and keeps the answer', async () => {
		await renderCarePlan(() =>
			Promise.resolve(new RefusalError('Check what you entered.', { answer: 'Keep the answer under 200 characters' }, 400))
		);

		await testPage.getByRole('button', { name: 'Change: Music' }).click();
		await testPage.getByLabelText('Music').fill('A very long answer');
		await testPage.getByRole('button', { name: 'Save' }).click();

		const link = testPage.getByRole('link', { name: 'Keep the answer under 200 characters' });
		await expect.element(link).toBeVisible();
		await expect.poll(() => document.activeElement?.contains(link.element())).toBe(true);
		await expect.element(testPage.getByLabelText('Music')).toHaveValue('A very long answer');
		expect(testPage.getByText('Keep the answer under 200 characters').elements()).toHaveLength(2);
	});

	it('puts a 403 in a focused error Notice and no summary', async () => {
		await renderCarePlan(() => Promise.resolve(new RefusalError('You cannot change the Care Plan.', undefined, 403)));

		await testPage.getByRole('button', { name: 'Change: Music' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByText('You cannot change the Care Plan.')).toHaveFocus();
		expect(testPage.getByText('There is a problem').elements()).toHaveLength(0);
		await expect.element(testPage.getByLabelText('Music')).toBeVisible();
	});

	it("uses the screen's own message when the save only says it was refused", async () => {
		await renderCarePlan(() => Promise.resolve(false), 'We could not save the answer.');

		await testPage.getByRole('button', { name: 'Change: Music' }).click();
		await userEvent.keyboard('{Escape}');
		await testPage.getByRole('button', { name: 'Change: Music' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect
			.element(testPage.getByRole('link', { name: 'We could not save the answer.' }))
			.toHaveAttribute('href', expect.stringMatching(/-music$/));
	});
});
