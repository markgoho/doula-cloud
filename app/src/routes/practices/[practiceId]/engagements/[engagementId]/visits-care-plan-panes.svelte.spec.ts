/*
 * The Visits pane and the Care Plan pane, rendered on their own (#2755, item
 * 18's refused saves, 20a and 20b's saved words, item 2's "Coming up" from the
 * read's `upcoming`, item 14's acts in the entry's left column).
 */
import { sentJson } from '#testing/sentRequests.js';
import { defined } from '#testing/defined.js';
import { createRawSnippet } from 'svelte';
import { page as testPage, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import { RefusalError } from '#lib/formErrors.js';
import type { Visit } from '#lib/engagementDetail.js';
import type { Field } from '#lib/planInstance.js';
import type { VisitAssignee } from '#lib/staff.js';
import '#lib/styles/app.css';
import VisitsPaneComponent from './VisitsPane.svelte';
import type { Properties as VisitsPaneProperties } from './VisitsPane.types.js';
import CarePlanPane from './CarePlanPane.svelte';
// jscpd:ignore-start -- the sibling Engagement specs' mock preamble: vi.mock is hoisted per file, so each spec writes its own
import { toPageState } from '../../../../routeFixture.js';
import { fixture, session } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { componentOf } from '#testing/componentOf.js';
import { loadedVisitsSection, visitOf as visit } from '#testing/visitsSection.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();
// jscpd:ignore-end

const VisitsPane = componentOf<VisitsPaneProperties>(VisitsPaneComponent);

const coming = visit('coming', { scheduledAt: '2026-12-22T18:00:00Z', notes: 'Bring the birth ball.' });
const unscheduled = visit('unscheduled', { staffName: 'Jordan Reyes', staffId: 'staff-2' });
const earlier = visit('earlier', { scheduledAt: '2026-11-02T15:00:00Z', notes: 'Walked through the plan.' });
const earliestNoNotes = visit('earliest', { scheduledAt: '2026-10-02T15:00:00Z' });

const failure = createRawSnippet((what: () => string) => ({
	render: () => `<p>We couldn't load ${what()}.</p>`
}));

async function renderVisits(
	options: {
		upcoming?: Visit[];
		waitingListItems?: Visit['listItems'];
		items?: Visit[];
		hasMore?: boolean;
		older?: Visit[];
		doulas?: VisitAssignee[];
		isCareEnded?: boolean;
		missingLengths?: VisitsPaneProperties['missingLengths'];
	} = {}
) {
	await testPage.viewport(1280, 900);
	const { section, changed, stored } = await loadedVisitsSection({
		first: {
			upcoming: options.upcoming ?? [],
			items: options.items ?? [earlier],
			hasMore: options.hasMore ?? false,
			nextCursor: options.hasMore ? 'older' : undefined,
			waitingListItems: options.waitingListItems
		},
		older: () => jsonResponse({ upcoming: [], items: options.older ?? [], hasMore: false })
	});
	await render(VisitsPane, {
		section,
		session: { ...session, roles: ['owner', 'doula'], timezone: 'America/New_York', onCallChangesAt: '08:00' },
		reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
		doulas: options.doulas,
		onBirth: ['staff-1'],
		rosterError: '',
		isClientErased: false,
		isCareEnded: options.isCareEnded ?? false,
		missingLengths: options.missingLengths ?? [],
		erasedBecause: () => '',
		loadFailure: failure
	});
	return { section, changed, stored };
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

async function fillWhen(day: string, time: string) {
	await testPage.getByLabelText('Day', { exact: true }).fill(day);
	await testPage.getByLabelText('Time', { exact: true }).fill(time);
}

async function addVisitAt(day: string, time: string) {
	await testPage.getByRole('button', { name: 'Add a Visit' }).first().click();
	await fillWhen(day, time);
	await testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: 'Add a Visit', exact: true }).click();
}

async function chooseDoula(name: string) {
	await testPage.getByRole('button', { name: /^(Change|Choose a) Doula$/ }).click();
	await testPage.getByRole('list', { name: 'Doulas' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

async function addVisitFor(doula: string, day: string, time: string) {
	await testPage.getByRole('button', { name: 'Add a Visit' }).first().click();
	await chooseDoula(doula);
	await fillWhen(day, time);
	await testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: 'Add a Visit', exact: true }).click();
}

async function moveTo(day: string, time: string, opener: string | RegExp) {
	await testPage.getByRole('button', { name: opener }).click();
	await fillWhen(day, time);
	await testPage.getByRole('button', { name: /^(Move|Schedule) the Visit$/ }).click();
}

const paths = (answer: () => Promise<Response>) => (path: string) =>
	path.endsWith('/visit-assignees') ? Promise.resolve(jsonResponse({ items: twoDoulas })) : answer();

async function reassignToJordan() {
	await testPage.getByRole('button', { name: 'Reassign' }).click();
	await testPage.getByLabelText('Who takes this Visit instead?').selectOptions('Jordan Reyes');
	await testPage.getByRole('button', { name: 'Reassign the Visit' }).click();
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

async function saveRefusedThenTaken(problem: string, href: string) {
	await testPage.getByRole('button', { name: 'Save changes' }).click();
	await expect.element(testPage.getByRole('link', { name: problem })).toHaveAttribute('href', href);

	apiFetchWithSession.mockClear();
	apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse({})));
	await testPage.getByRole('button', { name: 'Save changes' }).click();
}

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
		apiFetchWithSession.mockImplementation(() => jsonResponse({ upcoming: [], items: [older], hasMore: false }));
		await renderVisits({ upcoming: [coming], items: [earlier], hasMore: true });

		await testPage.getByRole('button', { name: 'Show earlier Visits' }).click();

		await expect.element(testPage.getByText('The first meeting.')).toBeVisible();
		await expect.element(testPage.getByText('Bring the birth ball.')).toBeVisible();
		await expect.poll(() => document.activeElement?.id).toBe('visit-older');
		expect(testPage.getByRole('button', { name: 'Show earlier Visits' }).elements()).toHaveLength(0);
	});
});

describe('Visits: the acts in the entry', () => {
	it("describes each act by the Visit's day, in the entry's left column", async () => {
		await renderVisits({ upcoming: [coming, unscheduled], items: [], doulas: twoDoulas });

		const unnoted = testPage.getByRole('button', { name: 'Change the Visit not yet scheduled' });
		await expect.element(unnoted).toHaveAccessibleDescription('Not yet scheduled');
		const change = testPage.getByRole('button', { name: 'Change the Visit on' });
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

	it('puts focus in Notes on changing an earlier Visit with none (#4036)', async () => {
		await renderVisits({ upcoming: [], items: [earliestNoNotes] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		await expect.element(testPage.getByLabelText('Notes')).toHaveFocus();
	});

	it('puts focus in Notes on changing an upcoming Visit with none (#4036)', async () => {
		await renderVisits({ upcoming: [unscheduled], items: [] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		await expect.element(testPage.getByLabelText('Notes')).toHaveFocus();
	});

	it('names the Visit in each act, beginning with its visible word', async () => {
		await renderVisits({ upcoming: [coming, unscheduled], items: [], doulas: twoDoulas });

		await expect
			.element(testPage.getByRole('button', { name: 'Change the Visit not yet scheduled', exact: true }))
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
	it('starts at the length where the hours wait on it, and says so when it is saved without one', async () => {
		await renderVisits({ upcoming: [], items: [earlier], missingLengths: [{ visitId: 'earlier', staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', at: '2026-11-02T15:00:00Z' }] });
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse({})));

		await testPage.getByRole('button', { name: 'Change' }).click();
		await expect.element(testPage.getByLabelText('Hours', { exact: true })).toHaveFocus();
		await testPage.getByLabelText('Notes', { exact: true }).fill('Slept from two.');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await expect.element(testPage.getByText('Visit saved: Mon Nov 2, 10:00am. No length recorded.')).toHaveFocus();
	});

	it('says the day and time of a Visit saved with a new note', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({}));
		await renderVisits({ upcoming: [coming], items: [] });

		await changeAndSave('Notes', 'Bring the ball and the playlist.');

		const saved = testPage.getByText('Visit saved: Tue Dec 22, 1:00pm.');
		await expect.element(saved).toBeVisible();
		await expect.element(saved).toHaveFocus();
	});

	it('says "Not yet scheduled" when a Visit with no day has its notes saved', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({}));
		await renderVisits({ upcoming: [unscheduled], items: [] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		await testPage.getByLabelText('Notes', { exact: true }).fill('Met at the clinic.');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await expect.element(testPage.getByText('Visit saved. Not yet scheduled.')).toHaveFocus();
	});
});

describe('Visits: what the read did not bring', () => {
	it('says "No Visits yet." with Add a Visit when the Engagement has none (#3030)', async () => {
		await renderVisits({ upcoming: [], items: [] });

		await expect.element(testPage.getByText('No Visits yet.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add a Visit' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Coming up' }).elements()).toHaveLength(0);
	});

	it('says an earlier page could not be read, and keeps the button to read it (#3030)', async () => {
		apiFetchWithSession.mockImplementation(() => jsonResponse('the page is down', 500));
		await renderVisits({ items: [earlier], hasMore: true });

		await testPage.getByRole('button', { name: 'Show earlier Visits' }).click();

		await expect.element(testPage.getByText("We couldn't load more Visits.")).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).toBeVisible();
		await expect.element(testPage.getByText('Walked through the plan.')).toBeVisible();
	});

	it('closes a change that changed nothing without sending anything', async () => {
		const { changed } = await renderVisits({ upcoming: [coming], items: [] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
		expect(changed).not.toHaveBeenCalled();
	});
});

describe('Visits: Move and Schedule (#3655)', () => {
	it('offers Move on a Visit with a day and Schedule on one without, each named for its Visit', async () => {
		await renderVisits({ upcoming: [coming, unscheduled], items: [earlier] });

		await expect
			.element(testPage.getByRole('button', { name: 'Move the Visit on Tue Dec 22, 1:00pm', exact: true }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Schedule the Visit not yet scheduled', exact: true }))
			.toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /^Move the Visit on Mon Nov 2/ })).toBeVisible();
		const acts = testPage.getByRole('button', { name: 'Move the Visit on Tue Dec 22, 1:00pm' }).element().closest('.acts')!;
		expect([...acts.querySelectorAll('button')].map((button) => button.textContent.trim())).toEqual(['Move', 'Change']);
	});

	it('moves a Visit in the Schedule\'s drawer, reads the Visits again and returns focus to Move', async () => {
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse({ clientEmailed: true })));
		const { changed } = await renderVisits({ upcoming: [coming], items: [] });

		await moveTo('2026-12-29', '10:00', /^Move the Visit on/);

		const [url, init] = defined(apiFetchWithSession.mock.calls[0]);
		expect(url).toBe('/api/practices/practice-1/engagements/engagement-1/visits/coming/schedule');
		expect(sentJson(init)).toEqual({ scheduledAt: '2026-12-29T15:00:00.000Z', was: expect.anything() as unknown });
		await vi.waitFor(() => expect(changed).toHaveBeenCalledWith('visitMoved'));
		await expect.element(testPage.getByText('Visit saved: Tue Dec 29, 10:00am. We emailed the Client to say so.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /^Move the Visit on/ })).toHaveFocus();
	});

	it('gives a Visit with no day its first one from Schedule', async () => {
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse({})));
		const { changed } = await renderVisits({ upcoming: [unscheduled], items: [] });

		await moveTo('2026-12-30', '09:30', /^Schedule the Visit/);

		await vi.waitFor(() => expect(changed).toHaveBeenCalledWith('visitMoved'));
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
		const [url, init] = defined(apiFetchWithSession.mock.calls[0]);
		expect(url).toBe('/api/practices/practice-1/engagements/engagement-1/visits/unscheduled/schedule');
		expect(sentJson(init)).toEqual({ scheduledAt: '2026-12-30T14:30:00.000Z', was: {} });
		// The drawer closed, so the step is not offered a second time.
		await expect.element(testPage.getByRole('button', { name: 'Schedule the Visit', exact: true })).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Visit saved: Wed Dec 30, 9:30am.')).toBeVisible();
	});

	it('clears the day from the Move drawer', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({}));
		await renderVisits({ upcoming: [coming], items: [] });

		await testPage.getByRole('button', { name: /^Move the Visit on/ }).click();
		await testPage.getByRole('button', { name: 'Clear the day' }).click();

		await expect.element(testPage.getByText('Visit saved. Not yet scheduled.')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
		const [url, init] = defined(apiFetchWithSession.mock.calls[0]);
		expect(url).toBe('/api/practices/practice-1/engagements/engagement-1/visits/coming/schedule');
		expect(sentJson(init)).toEqual({ was: expect.anything() as unknown });
	});

	it('names the day and time still missing and sends nothing', async () => {
		await renderVisits({ upcoming: [unscheduled], items: [] });

		await moveTo('2026-12-30', '', /^Schedule the Visit/);

		await expect.element(testPage.getByRole('link', { name: 'Enter the time of the Visit' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('puts a refusal in the drawer and keeps what was typed', async () => {
		apiFetchWithSession.mockImplementation(() => refuse(403, 'You cannot move this Visit.'));
		await renderVisits({ upcoming: [coming], items: [] });

		await moveTo('2026-12-29', '10:00', /^Move the Visit on/);

		await expect.element(testPage.getByText('You cannot move this Visit.')).toHaveFocus();
		await expect.element(testPage.getByLabelText('Day', { exact: true })).toHaveValue('2026-12-29');
	});

	it('returns focus to Move on Cancel and leaves the Visit alone', async () => {
		await renderVisits({ upcoming: [coming], items: [] });

		await testPage.getByRole('button', { name: /^Move the Visit on/ }).click();
		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByRole('button', { name: /^Move the Visit on/ })).toHaveFocus();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});
});

describe('Visits: Add a Visit (#3655)', () => {
	it('adds a Visit with no day from the Schedule\'s drawer, which asks nothing about whose care', async () => {
		apiFetchWithSession.mockResolvedValue(jsonResponse({ visitId: 'new', staffId: 'staff-1', notifiedStaffIds: [] }));
		const { changed } = await renderVisits({ upcoming: [], items: [] });

		await testPage.getByRole('button', { name: 'Add a Visit' }).first().click();
		await expect.element(testPage.getByRole('button', { name: 'Change whose care' })).not.toBeInTheDocument();
		await testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await expect.element(testPage.getByText('Your Visit is added.')).toBeVisible();
		expect(sentJson(defined(apiFetchWithSession.mock.calls[0])[1])).toEqual({});
		expect(changed).toHaveBeenCalledWith('visitAdded');
		await expect.element(testPage.getByRole('button', { name: 'Add a Visit' }).first()).toHaveFocus();
	});

	it('names the Doula and who was emailed when an Owner adds a Visit for a colleague', async () => {
		apiFetchWithSession.mockImplementation(
			paths(() => Promise.resolve(jsonResponse({ visitId: 'new', staffId: 'staff-2', notifiedStaffIds: ['staff-2'], clientEmailed: true })))
		);
		await renderVisits({ upcoming: [], items: [], doulas: twoDoulas });

		await testPage.getByRole('button', { name: 'Add a Visit' }).first().click();
		await chooseDoula('Jordan Reyes');
		await fillWhen('2027-05-20', '10:15');
		await testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: 'Add a Visit', exact: true }).click();

		await expect.element(testPage.getByText('The Visit for Jordan Reyes is added. We emailed Jordan Reyes and the Client to say so.')).toBeVisible();
		const sent = apiFetchWithSession.mock.calls.filter(([, init]) => init?.method === 'POST');
		expect(sent.map(([path]) => path)).toEqual(['/api/practices/practice-1/engagements/engagement-1/visits']);
		expect(sentJson(sent[0]![1])).toEqual({ scheduledAt: '2027-05-20T14:15:00.000Z', staffId: 'staff-2' });
	});

	it('asks for the time when a day is given alone', async () => {
		await renderVisits({ upcoming: [], items: [] });

		await addVisitAt('2027-01-02', '');

		await expect.element(testPage.getByRole('link', { name: 'Enter the time of the Visit' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('leaves the step open and its answers alone when the Visits are read again behind it', async () => {
		const { section, stored } = await renderVisits({ upcoming: [coming], items: [] });

		await testPage.getByRole('button', { name: 'Add a Visit' }).first().click();
		await testPage.getByLabelText('Day', { exact: true }).fill('2027-01-02');
		apiFetchWithSession.mockImplementation(() => jsonResponse({ ...stored, upcoming: [], items: [earlier] }));
		await section.load();
		await expect.element(testPage.getByText('Walked through the plan.')).toBeInTheDocument();

		await expect.element(testPage.getByLabelText('Day', { exact: true })).toHaveValue('2027-01-02');
	});
});

function expectOneWrite(field: string, body: unknown) {
	expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
	const [url, init] = defined(apiFetchWithSession.mock.calls[0]);
	expect(url).toBe(`/api/practices/practice-1/engagements/engagement-1/visits/coming/${field}`);
	const { was, ...fields } = sentJson(init) as Record<string, unknown>;
	expect(was).toBeTypeOf('object');
	expect(fields).toEqual(body);
}

describe('Visits: several at once (#3936)', () => {
	it('leads to the days beside "Add a Visit"', async () => {
		apiFetchWithSession.mockImplementation(paths(() => refuse(400, 'Not asked.', {})));
		await renderVisits({ upcoming: [], items: [], doulas: twoDoulas });

		await expect
			.element(testPage.getByRole('link', { name: 'Add several Visits' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1/add-visits');
	});
});

describe('Visits: a refused save keeps what was typed and names the field (item 18)', () => {
	it('lists each field the BFF named in the drawer’s order, keeps the typed values, and focuses the summary', async () => {
		apiFetchWithSession.mockImplementation(
			paths(() =>
				refuse(400, 'Check what you entered.', {
					scheduledAt: 'Enter a date that is not in the past',
					staffId: 'Select who this Visit is for'
				})
			)
		);
		await renderVisits({ upcoming: [], items: [], doulas: twoDoulas });

		await addVisitFor('Jordan Reyes', '2020-01-02', '09:00');

		const summary = testPage.getByRole('alert').first();
		await expect.element(summary).toHaveTextContent('There is a problem');
		await expect
			.poll(() => document.activeElement?.contains(testPage.getByText('There is a problem').element()))
			.toBe(true);
		const lines = summary.getByRole('link').elements().map((link) => link.textContent.trim());
		expect(lines).toEqual(['Select who this Visit is for', 'Enter a date that is not in the past']);
		expect(testPage.getByText('Check what you entered.').elements()).toHaveLength(0);
		await expect.element(testPage.getByLabelText('Day', { exact: true })).toHaveValue('2020-01-02');
		await expect.element(testPage.getByRole('dialog', { name: 'Add a Visit' }).getByText('Jordan Reyes', { exact: true })).toBeVisible();
	});

	it("puts the BFF's own message in the summary, linked to the first field, when it names none", async () => {
		apiFetchWithSession.mockImplementation(() => refuse(400, 'That Visit cannot be added.'));
		await renderVisits({ upcoming: [], items: [] });

		await addVisitAt('2027-01-02', '09:00');

		const link = testPage.getByRole('link', { name: 'That Visit cannot be added.' });
		await expect.element(link).toHaveAttribute('href', '#add-visit-day');
		await expect.element(testPage.getByLabelText('Day', { exact: true })).toHaveValue('2027-01-02');
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(link).not.toBeInTheDocument();
		// #2103: back on the opener, not on the page.
		await expect.element(testPage.getByRole('button', { name: 'Add a Visit' }).first()).toHaveFocus();
	});

	it('shows a 403 as one focused error Notice above the Buttons, with the drawer open and what was typed kept', async () => {
		apiFetchWithSession.mockImplementation(() => refuse(403, 'Only the Owner can add a Visit for someone else.'));
		await renderVisits({ upcoming: [], items: [] });

		await addVisitAt('2027-01-02', '09:00');

		const notice = testPage.getByText('Only the Owner can add a Visit for someone else.');
		await expect.element(notice).toHaveFocus();
		expect(testPage.getByText('There is a problem').elements()).toHaveLength(0);
		await expect.element(testPage.getByLabelText('Day', { exact: true })).toHaveValue('2027-01-02');
		await expect.element(testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: 'Add a Visit', exact: true })).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		expect(testPage.getByText('Only the Owner can add a Visit for someone else.').elements()).toHaveLength(0);
	});

	it('records a Visit start time and duration, sending only what changed', async () => {
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse({})));
		const { changed } = await renderVisits({ upcoming: [coming], items: [] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		await expect.element(testPage.getByText('Leave it empty if it started at 1:00pm, as planned.')).toBeVisible();
		await testPage.getByLabelText('Started at').fill('2027-03-15T10:30');
		await testPage.getByLabelText('Hours').fill('10');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await vi.waitFor(() => expect(changed).toHaveBeenCalledWith('visitChanged'));
		expectOneWrite('timing', { startedAt: '2027-03-15T14:30:00.000Z', durationMinutes: 600 });
	});

	it('changes the type of a Visit alone, and names it when the BFF refuses it', async () => {
		apiFetchWithSession.mockImplementation(() => refuse(400, 'Check what you entered.', { type: 'Choose Prenatal, Birth or Postpartum' }));
		const { changed } = await renderVisits({ upcoming: [{ ...coming, type: 'birth' }], items: [] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		const types = testPage.getByRole('group', { name: 'Visit type' });
		await expect.element(types.getByRole('radio', { name: 'Birth' })).toBeChecked();
		await types.getByRole('radio', { name: 'Prenatal' }).click();
		await saveRefusedThenTaken('Choose Prenatal, Birth or Postpartum', '#change-visit-type-coming-prenatal');

		await vi.waitFor(() => expect(changed).toHaveBeenCalledWith('visitChanged'));
		expectOneWrite('type', { type: 'prenatal' });
	});

	it('asks where it happened with nothing chosen, sends the answer, and shows the one recorded', async () => {
		apiFetchWithSession.mockImplementation(() => refuse(400, 'Check what you entered.', { place: 'Choose where the Visit happened' }));
		const { changed } = await renderVisits({ upcoming: [coming], items: [] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		const places = testPage.getByRole('group', { name: 'Where it happened' });
		await expect.element(places.getByRole('radio', { checked: true })).not.toBeInTheDocument();
		await places.getByRole('radio', { name: 'Video, with the Client at home' }).click();
		await saveRefusedThenTaken('Choose where the Visit happened', '#change-visit-place-coming-home');

		await vi.waitFor(() => expect(changed).toHaveBeenCalledWith('visitChanged'));
		expectOneWrite('place', { place: 'video_home' });
	});

	it('shows where a Visit happened', async () => {
		await renderVisits({ upcoming: [{ ...coming, place: 'birth_center' }], items: [] });

		await expect.element(testPage.getByText('A birth center')).toBeVisible();
	});

	it('shows a recorded start and duration, and clears the duration when emptied', async () => {
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse({})));
		await renderVisits({ upcoming: [{ ...coming, startedAt: '2027-03-15T14:30:00Z', durationMinutes: 1 }], items: [] });
		await expect.element(testPage.getByText(/^Started .*, 1 minute$/)).toBeVisible();

		await testPage.getByRole('button', { name: 'Change' }).click();
		await testPage.getByLabelText('Minutes').fill('');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledTimes(1));
		expect(defined(defined(apiFetchWithSession.mock.calls[0])[1]).body).toMatch(/^\{"durationMinutes":null,"was":/);
	});

	it('refuses a length that cannot be read without sending it', async () => {
		await renderVisits({ upcoming: [coming], items: [] });

		await testPage.getByRole('button', { name: 'Change' }).click();
		await testPage.getByLabelText('Hours').fill('half an hour');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await expect
			.element(testPage.getByRole('link', { name: 'Enter how long it lasted in hours and minutes, up to 72 hours' }))
			.toHaveAttribute('href', '#change-visit-duration-coming-hours');
		await expect.element(testPage.getByLabelText('Hours')).toHaveValue('half an hour');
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

	it('says before a reassign that it adds the Doula to the birth (#4502)', async () => {
		await renderVisits({ items: [earlier], doulas: twoDoulas });

		await testPage.getByRole('button', { name: 'Reassign' }).click();
		await testPage.getByLabelText('Who takes this Visit instead?').selectOptions('staff-2');

		await expect.element(testPage.getByRole('status').getByText('Adds Jordan Reyes to this birth')).toBeVisible();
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

	it('names the Doula whose Visits overlap before a reassign, and reassigns anyway (#3935)', async () => {
		await renderVisits({ upcoming: [coming], items: [], doulas: twoDoulas });
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse(
				{
					code: 'VISIT_OVERLAP',
					message: 'Jordan Reyes already has a Visit then',
					overlaps: [{ staffId: 'staff-2', staffName: 'Jordan Reyes', scheduledAt: '2026-12-22T17:00:00Z', scheduledEndAt: '2026-12-22T19:00:00Z' }]
				},
				409
			)
		);

		await reassignToJordan();
		await expect.element(testPage.getByText(/Overlaps another Visit: Jordan Reyes, Tue Dec 22/)).toHaveFocus();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ notifiedStaffIds: [] }));
		await testPage.getByRole('button', { name: 'Reassign anyway' }).click();

		await expect.element(testPage.getByText(/is Jordan Reyes's now/)).toBeVisible();
		expect(sentJson(apiFetchWithSession.mock.calls.at(-1)?.[1] as RequestInit)).toEqual({ staffId: 'staff-2', allowOverlap: true });
	});

	it('draws the planned end beside the start', async () => {
		await renderVisits({ upcoming: [visit('night', { scheduledAt: '2026-12-23T03:00:00Z', scheduledEndAt: '2026-12-23T11:00:00Z' })] });

		await expect.element(testPage.getByText('Tue Dec 22, 10:00pm to Wed 6:00am')).toBeVisible();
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
		await testPage.getByRole('dialog', { name: 'Add a Visit' }).getByRole('button', { name: 'Add a Visit', exact: true }).click();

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
		section: {
			instance: {
				engagementId: 'engagement-1',
				planType: 'care_plan',
				fields: planFields,
				answers: { music: 'Quiet' }
			},
			isRead: true,
			isUnread: false,
			error,
			isBusy: false,
			load: async () => {},
			start: async () => {},
			draft: {},
			conflicts: [],
			openAnswer: () => {},
			changeAnswer: () => {},
			useSaved: () => {},
			closeAnswer: onDismiss,
			saveAnswer: onSaveAnswer
		},
		clientName: 'Millie Boyd',
		timeZone: 'America/New_York',
		isClientErased: false,
		erasedBecause: () => '',
		loadFailure: failure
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
		await renderCarePlan(() => Promise.resolve(false), "We couldn't save the answer. Try again.");

		await testPage.getByRole('button', { name: 'Change: Music' }).click();
		await userEvent.keyboard('{Escape}');
		await testPage.getByRole('button', { name: 'Change: Music' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect
			.element(testPage.getByRole('link', { name: "We couldn't save the answer. Try again." }))
			.toHaveAttribute('href', expect.stringMatching(/-music$/));
	});
});

const list = () => testPage.getByRole('group', { name: 'To go over' });

describe('the list for the next Visit', () => {
	const asked = { itemId: 'item-1', text: 'Night feeds', addedBy: 'Jordan Client', addedAt: '2026-12-17T15:00:00Z' };

	it('is on the Visit that takes it, where Staff add to it and mark an item done', async () => {
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse(asked)));
		const { changed } = await renderVisits({ upcoming: [{ ...coming, takesListItems: true, listItems: [asked] }, unscheduled] });
		await expect.element(list().getByText(/^Added by Jordan Client, Dec 17/)).toBeVisible();

		await list().getByRole('button', { name: 'Mark done: Night feeds' }).click();
		await expect.element(list().getByText('Marked done')).toBeVisible();
		await list().getByRole('button', { name: 'Add to the list' }).click();
		await list().getByLabelText('Add to the list').fill('Car seat');
		await list().getByRole('button', { name: 'Add', exact: true }).click();
		await expect.element(list().getByText('Added', { exact: true })).toBeVisible();

		expect(apiFetchWithSession.mock.calls.map(([path]) => path)).toEqual([
			'/api/practices/practice-1/engagements/engagement-1/visit-list/item-1/done',
			'/api/practices/practice-1/engagements/engagement-1/visit-list'
		]);
		expect(changed.mock.calls).toEqual([['visitListChanged'], ['visitListChanged']]);
	});

	it('lets the reader change and remove an item they added, and not the Client\'s', async () => {
		const own = { itemId: 'item-2', text: 'Car seat', addedBy: 'Priya Raman', addedByStaffId: session.staffId, addedAt: '2026-12-17T15:00:00Z' };
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse(own)));
		const { changed } = await renderVisits({ upcoming: [{ ...coming, takesListItems: true, listItems: [asked, own] }] });
		await expect.element(list().getByRole('button', { name: 'Change: Night feeds' })).not.toBeInTheDocument();
		await expect.element(list().getByRole('button', { name: 'Remove: Night feeds' })).not.toBeInTheDocument();

		await list().getByRole('button', { name: 'Change: Car seat' }).click();
		await list().getByLabelText('Change the item').fill('Stroller');
		await list().getByRole('button', { name: 'Save' }).click();
		await expect.element(list().getByText('Saved', { exact: true })).toBeVisible();
		await list().getByRole('button', { name: 'Remove: Car seat' }).click();
		await list().getByRole('button', { name: 'Remove', exact: true }).click();
		await expect.element(list().getByText('Removed', { exact: true })).toBeVisible();

		const url = '/api/practices/practice-1/engagements/engagement-1/visit-list/item-2';
		expect(apiFetchWithSession.mock.calls.map(([path, init]) => [init?.method, path])).toEqual([['PUT', url], ['DELETE', url]]);
		expect(changed.mock.calls).toEqual([['visitListChanged'], ['visitListChanged']]);
	});

	it('leaves removing alone once care has ended', async () => {
		const own = { ...asked, addedByStaffId: session.staffId };
		await renderVisits({ waitingListItems: [own], isCareEnded: true });
		await expect.element(list().getByRole('button', { name: 'Remove: Night feeds' })).toBeVisible();
		await expect.element(list().getByRole('button', { name: 'Change: Night feeds' })).not.toBeInTheDocument();
	});

	it('shows what is waiting while no Visit is to come, with nothing to add', async () => {
		await renderVisits({ waitingListItems: [asked] });
		await expect.element(list().getByText('Kept for the next Visit')).toBeVisible();
		await expect.element(list().getByRole('button', { name: 'Mark done: Night feeds' })).toBeVisible();
		await expect.element(list().getByRole('button', { name: 'Add to the list' })).not.toBeInTheDocument();
	});
});
