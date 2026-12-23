/*
 * #1093's section on a birth's own page, as the record draws it (ADR-0077,
 * #3540): a bar for this one birth, and three quiet acts that each open a
 * drawer. The gap in cover leads the page, with the Doulas who could take it.
 */
import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createRawSnippet } from 'svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import '#lib/styles/app.css';
import Page from './EngagementScreen.svelte';
import OnCallPane from './OnCallPane.svelte';
import { OnCallSection, type OnCallScreen } from './onCallSection.svelte.js';
import { toApiResponder, toPageState } from '../../../../routeFixture.js';
import { asDoula, detail as fixtureDetail, fixture, onCallPanel, session } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
import { followTheRecordAddress, openSection } from '#testing/recordAddress.svelte.js';
import { goto } from '$app/navigation';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('$app/navigation', () => ({ goto: vi.fn(), afterNavigate: vi.fn() }));
followTheRecordAddress(goto);

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const nobodyOn = (path: string) =>
	path.endsWith('/on-call') && !path.includes('coverage')
		? jsonResponse({
				noWindowReason: 'nobody_attached',
				rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14, overridden: false, practice: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 } },
				doulas: [],
				gaps: []
			})
		: undefined;

const answer = (panel: unknown) => (path: string) =>
	path.endsWith('/on-call') && !path.includes('coverage') ? jsonResponse(panel) : undefined;

const gapsPath = '/api/practices/practice-1/engagements/engagement-1/coverage-gaps';

beforeEach(() => {
	apiFetchWithSession.mockReset();
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-11-14T15:00:00Z'));
});

afterEach(() => {
	vi.useRealTimers();
});

/**
 * Renders the page with the fixture answering every read, and `extra`
 * answering the writes this section makes on top of them.
 */
async function setupOnCall(
	extra: (path: string, init?: RequestInit) => Response | undefined = () => {},
	data?: Data
) {
	await testPage.viewport(1440, 900);
	const respond = toApiResponder(fixture);
	const rendered = { ...(data ?? { ...fixtureDetail, session }), birthOutcome: undefined, pregnancyEndedOn: undefined };
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		const extraAnswer = extra(path, init);
		if (extraAnswer) return Promise.resolve(extraAnswer);
		// A write reads the Engagement again, and it is this one.
		return path.endsWith('/engagements/engagement-1') ? Promise.resolve(jsonResponse(rendered)) : respond(path);
	});
	await render(Page, { data: rendered });
	await expect.element(testPage.getByRole('region', { name: 'On call' })).toBeVisible();
}

/**
 * The pane alone, on the real module with the fixture answering it: what
 * needs no record around it.
 */
async function setupPane(
	extra: (path: string, init?: RequestInit) => Response | undefined = () => {},
	data?: Data,
	screen: Partial<OnCallScreen> = {}
) {
	await testPage.viewport(1440, 900);
	const respond = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		const extraAnswer = extra(path, init);
		return extraAnswer ? Promise.resolve(extraAnswer) : respond(path);
	});
	const rendered = data ?? { ...fixtureDetail, session };
	const current = { ...rendered, birthOutcome: undefined, pregnancyEndedOn: undefined };
	const section = new OnCallSection({
		facts: { current, changed: () => section.load(), reads: () => {} },
		session: () => rendered.session,
		reference: () => ({ practiceId: 'practice-1', engagementId: 'engagement-1' }),
		isAttachQuestion: () => false,
		canGiveDueDate: () => false,
		giveDueDate: () => {},
		putDoulaOn: () => {},
		say: () => {},
		...screen
	});
	await section.load();
	await render(OnCallPane, {
		section,
		loadFailure: createRawSnippet(() => ({ render: () => '<p>Could not load.</p>' }))
	});
}

type Data = typeof fixtureDetail & { session: typeof session & { hasOtherOwnerOrAdmin?: boolean; hasOtherStaff?: boolean } };

const sentBody = (init: RequestInit | null | undefined) => JSON.parse(bodyText(init)) as Record<string, unknown>;

const asDoulaData = () => asDoula.props!.data as Data;

const button = (name: string | RegExp) => testPage.getByRole('button', { name, exact: typeof name === 'string' });
const visitPicker = () => testPage.getByRole('dialog', { name: 'Add a Visit' }).getByLabelText('Doula');
const daysChange = (name: string) => button(`Change days for ${name}`);
const gapChange = () => button(/^Change when .+ cannot be reached, from /).first();
const putOnCall = (name: string) => button(`Add, ${name}`);
const recordGapOpener = () => button('Add time away').last();

async function setupDays(extra?: (path: string, init?: RequestInit) => Response | undefined, data?: Data) {
	await setupPane(extra, data);
	await button('Change days').click();
}

async function setupAway(extra?: (path: string, init?: RequestInit) => Response | undefined, data?: Data) {
	await setupPane(extra, data);
	await button('Add time away').first().click();
}

/**
 * The page as setupOnCall renders it, with the gap form opened (#2042).
 */
async function setupGapForm(extra?: (path: string, init?: RequestInit) => Response | undefined, data?: Data) {
	await setupAway(extra, data);
	await recordGapOpener().click();
}

const gapStaffField = () => testPage.getByRole('combobox', { name: 'Doula who cannot be reached' });
const coveringField = () => testPage.getByRole('combobox', { name: 'Who is covering' });
const optionNames = (select: ReturnType<typeof testPage.getByRole>) =>
	select
		.getByRole('option')
		.elements()
		.map((option) => option.textContent.trim());
const summaryLinks = () =>
	testPage
		.getByRole('alert')
		.getByRole('link')
		.elements()
		.map((link) => [link.textContent.trim(), link.getAttribute('href')]);

async function setupRecordingPosts(
	setup: typeof setupAway,
	also: (path: string) => Response | undefined = () => {}
) {
	const posted: RequestInit[] = [];
	await setup((path, init) => {
		if (path === gapsPath && init?.method === 'POST') {
			posted.push(init);
			return jsonResponse({ id: 'gap-3' }, 201);
		}
		return also(path);
	});
	return posted;
}

const setupGapFormRecordingPosts = (also?: (path: string) => Response | undefined) => setupRecordingPosts(setupGapForm, also);
const setupAwayRecordingPosts = (also?: (path: string) => Response | undefined) => setupRecordingPosts(setupAway, also);

async function submitGap({
	staff,
	from,
	until,
	reason
}: { staff?: string; from?: string; until?: string; reason?: string } = {}) {
	if (staff) await gapStaffField().selectOptions(staff);
	if (from) await testPage.getByLabelText('From', { exact: true }).fill(from);
	if (until) await testPage.getByLabelText('Until', { exact: true }).fill(until);
	if (reason) await testPage.getByLabelText('Reason', { exact: true }).fill(reason);
	await testPage.getByRole('button', { name: 'Record this time' }).click();
}

describe('the on-call section after a Visit puts a Doula on the birth (#2568)', () => {
	const onCallWithoutBo = { ...onCallPanel, doulas: [onCallPanel.doulas[0]] };

	it('lists the Doula a saved Visit attaches, without a reload', async () => {
		let isSaved = false;
		await setupOnCall((path, init) => {
			if (path.endsWith('/on-call')) return jsonResponse(isSaved ? onCallPanel : onCallWithoutBo);
			if (init?.method === 'POST' && path.endsWith('/visits')) {
				isSaved = true;
				return jsonResponse({ visitId: 'visit-3', staffId: 'staff-2', notifiedStaffIds: [] }, 201);
			}
			return;
		});

		await openSection('Visits');
		await testPage.getByRole('button', { name: 'Add a Visit' }).click();
		await visitPicker().selectOptions('Jordan Reyes');
		await testPage.getByRole('button', { name: 'Add Visit' }).click();

		await openSection('On call');
		await button('Change days').click();
		await expect.element(daysChange('Bo Ng')).toBeVisible();
	});

	it('lists the Doula a reassigned Visit attaches, without a reload', async () => {
		let isSaved = false;
		await setupOnCall((path, init) => {
			if (path.endsWith('/on-call')) return jsonResponse(isSaved ? onCallPanel : onCallWithoutBo);
			if (init?.method === 'PATCH' && path.includes('/visits/')) {
				isSaved = true;
				return jsonResponse({ visitId: 'visit-1', staffId: 'staff-2', notifiedStaffIds: [] });
			}
			return;
		});

		await openSection('Visits');
		await testPage.getByRole('button', { name: 'Reassign' }).first().click();
		await testPage.getByLabelText('Who takes this Visit instead?').selectOptions('Jordan Reyes');
		await testPage.getByRole('button', { name: 'Reassign the Visit', exact: true }).click();

		await openSection('On call');
		await button('Change days').click();
		await expect.element(daysChange('Bo Ng')).toBeVisible();
	});
});

describe('the on-call section on a birth (#1093)', () => {
	it('draws the bar of this one birth, and no list of Doulas under it', async () => {
		await setupOnCall();

		await expect.element(testPage.getByRole('region', { name: 'On call' }).getByRole('group')).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Doulas on this birth' }).query()).toBeNull();
	});

	it('shows a gap nobody is covering as the hole it is, beside one somebody is covering', async () => {
		await setupAway();

		await expect.element(testPage.getByText('Nobody covering')).toBeVisible();
		await expect.element(testPage.getByText('Persephone Vandermeulen-Achterberg, CD(DONA) covering')).toBeVisible();
	});

	it('draws a gap’s times with their clock, in the Practice’s zone', async () => {
		await setupAway();

		await expect.element(testPage.getByRole('dialog').getByText('Sat Oct 17, 6:00pm', { exact: false })).toBeVisible();
	});

	it('changes a gap: opens the form filled and saves it with a PUT to that gap', async () => {
		const puts: { path: string; body: Record<string, unknown> }[] = [];
		await setupAway((path, init) => {
			if (init?.method === 'PUT' && path.startsWith(gapsPath)) {
				puts.push({ path, body: sentBody(init) });
				return jsonResponse({ id: 'gap-1' });
			}
			return;
		});

		await gapChange().click();

		await expect.element(gapStaffField()).toHaveValue('staff-1');
		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveValue('2026-10-17T18:00');
		await expect.element(testPage.getByLabelText('Until', { exact: true })).toHaveValue('2026-10-18T06:00');
		await coveringField().selectOptions('Bo Ng');
		await testPage.getByRole('button', { name: 'Save this time' }).click();

		await vi.waitFor(() => expect(puts).toHaveLength(1));
		expect(defined(puts[0]).path).toBe(`${gapsPath}/gap-1`);
		expect(defined(puts[0]).body.coveringStaffId).toBe('staff-2');
		await expect.element(testPage.getByText(/cannot be reached is changed\./)).toBeVisible();
	});

	it('records a gap for a doula on the birth, and reads the section back', async () => {
		const posted = await setupGapFormRecordingPosts();

		await submitGap({ staff: 'Bo Ng', from: '2026-10-20T22:00', until: '2026-10-21T08:00', reason: 'Away overnight' });

		await vi.waitFor(() => expect(posted).toHaveLength(1));
		const body = sentBody(posted[0]);
		expect(body.staffId).toBe(defined(onCallPanel.doulas[1]).staffId);
		expect(body.reason).toBe('Away overnight');
		expect(body.coveringStaffId).toBeUndefined();
		await expect.element(testPage.getByText('The time Bo Ng cannot be reached is recorded.')).toBeVisible();
		await button('Add time away').first().click();
		await recordGapOpener().click();
		await expect.element(gapStaffField()).toHaveValue('');
	});

	// #1916, ADR-0055: which Doula cannot be reached is a fact about
	// someone else, and every Owner and Admin is told of the gap, so the
	// question opens with nobody chosen.
	describe('Doula who cannot be reached', () => {
		it('opens with nobody chosen', async () => {
			await setupGapForm();

			await expect.element(gapStaffField()).toHaveValue('');
			await expect.element(gapStaffField().getByRole('option', { name: 'Choose a Doula' })).toBeDisabled();
		});

		it('refuses a gap with no Doula chosen, in the summary and against the field, and sends nothing', async () => {
			const posted = await setupGapFormRecordingPosts();

			await submitGap({ from: '2026-10-20T22:00', until: '2026-10-21T08:00' });

			await expect
				.element(testPage.getByRole('link', { name: 'Select the Doula who cannot be reached' }))
				.toHaveAttribute('href', '#coverage-gap-staff');
			await expect.element(gapStaffField()).toHaveAttribute('aria-invalid', 'true');
			await expect.element(testPage.getByText('Select the Doula who cannot be reached').last()).toBeVisible();
			expect(posted).toHaveLength(0);
		});

		it('puts the BFF refusal of the Doula against the field', async () => {
			await setupGapForm((path, init) =>
				path === gapsPath && init?.method === 'POST'
					? jsonResponse(
							{
								code: 'invalid_argument',
								message: 'This time could not be saved.',
								details: { staffId: 'Choose a doula who is on this birth.' }
							},
							400
						)
					: undefined
			);

			await submitGap({ staff: 'Bo Ng', from: '2026-10-20T22:00', until: '2026-10-21T08:00' });

			await expect
				.element(testPage.getByRole('link', { name: 'Choose a doula who is on this birth.' }))
				.toHaveAttribute('href', '#coverage-gap-staff');
		});

		it('waits to list who can cover until the Doula is chosen, then leaves her out', async () => {
			await setupGapForm();

			await expect.element(coveringField()).toBeDisabled();
			expect(optionNames(coveringField())).toEqual(['Choose the Doula first']);

			await gapStaffField().selectOptions('Bo Ng');

			await vi.waitFor(() =>
				expect(optionNames(coveringField())).toEqual(['Nobody on call', 'Persephone Vandermeulen-Achterberg, CD(DONA)'])
			);
		});

		it('says nobody can cover, and draws no selects, when nobody else is on the birth', async () => {
			const alone = { ...onCallPanel, doulas: [onCallPanel.doulas[0]], gaps: [] };
			await setupPane(answer(alone), undefined, { isAttachQuestion: () => true });
			await button('Add time away').first().click();

			await expect
				.element(testPage.getByText('Nobody else is on this birth yet, so nobody can cover.'))
				.toBeVisible();
			await expect.element(testPage.getByRole('link', { name: 'Add a Doula' })).toBeVisible();
			expect(coveringField().query()).toBeNull();
			expect(gapStaffField().query()).toBeNull();
		});

		it('records the gap for the one Doula on the birth without asking which', async () => {
			const alone = { ...onCallPanel, doulas: [onCallPanel.doulas[0]], gaps: [] };
			const posted = await setupAwayRecordingPosts((path) =>
				path.endsWith('/on-call') && !path.includes('coverage') ? jsonResponse(alone) : undefined
			);

			await submitGap({ from: '2026-10-20T22:00', until: '2026-10-21T08:00' });

			await vi.waitFor(() => expect(posted).toHaveLength(1));
			expect(JSON.parse(defined(posted[0]).body as string)).toMatchObject({ staffId: defined(onCallPanel.doulas[0]).staffId });
		});

		it('tells a Doula who cannot put another Doula on the birth, in the form', async () => {
			const alone = { ...onCallPanel, doulas: [onCallPanel.doulas[0]], gaps: [] };
			await setupAway(answer(alone), asDoulaData());

			await expect.element(testPage.getByText('Only an Owner or Admin can put another Doula on this birth.')).toBeVisible();
			expect(testPage.getByRole('link', { name: 'Add a Doula' }).query()).toBeNull();
		});

		it('does not say every Owner and Admin is told to the Practice\'s only Owner and Admin', async () => {
			await setupGapForm(undefined, {
				...fixtureDetail,
				session: { ...session, roles: ['owner', 'admin', 'doula'], hasOtherOwnerOrAdmin: false }
			});

			await expect
				.element(testPage.getByText('Leave this unanswered where nobody is covering yet. Only a Doula on this birth can cover.'))
				.toBeVisible();
		});

		it('says only you can read the reason where nobody else is on Staff (#3152)', async () => {
			await setupGapForm(undefined, { ...fixtureDetail, session: { ...session, hasOtherStaff: false } });

			await expect.element(testPage.getByText('Optional. Only you can read it; the Client never does.')).toBeVisible();
		});

		it('gives the reason and cover questions their hints', async () => {
			await setupGapForm();

			await expect
				.element(testPage.getByText('Optional. Owners, Admins and the Doulas on this birth can read it; the Client never does.'))
				.toBeVisible();
			await expect
				.element(
					testPage.getByText(
						'Leave this unanswered where nobody is covering yet. Every Owner and Admin is told, to arrange cover. Only a Doula on this birth can cover.'
					)
				)
				.toBeVisible();
		});
	});

	// #1969: an empty From or Until reached `new Date('').toISOString()`,
	// and the browser's own "Invalid time value" was the gap's error.
	describe('From and Until', () => {
		it('refuses every empty question in one summary, in field order, against each field, and sends nothing', async () => {
			const posted = await setupGapFormRecordingPosts();

			await submitGap();

			await expect.element(testPage.getByRole('link', { name: 'Enter the From day and time' })).toBeVisible();
			expect(summaryLinks()).toEqual([
				['Select the Doula who cannot be reached', '#coverage-gap-staff'],
				['Enter the From day and time', '#coverage-gap-starts'],
				['Enter the Until day and time', '#coverage-gap-ends']
			]);
			await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveAttribute('aria-invalid', 'true');
			await expect.element(testPage.getByLabelText('Until', { exact: true })).toHaveAttribute('aria-invalid', 'true');
			await expect.element(testPage.getByText('Enter the Until day and time').last()).toBeVisible();
			expect(testPage.getByText('Invalid time value').query()).toBeNull();
			expect(posted).toHaveLength(0);
		});

		it('refuses an empty Until alone, with the Doula and From answered', async () => {
			await setupGapForm();

			await submitGap({ staff: 'Bo Ng', from: '2026-10-20T22:00' });

			await expect.element(testPage.getByRole('link', { name: 'Enter the Until day and time' })).toBeVisible();
			expect(summaryLinks()).toEqual([['Enter the Until day and time', '#coverage-gap-ends']]);
			expect(testPage.getByText('Invalid time value').query()).toBeNull();
		});

		it('refuses an Until that is not after From, against Until, and sends nothing', async () => {
			const posted = await setupGapFormRecordingPosts();

			await submitGap({ staff: 'Bo Ng', from: '2026-10-21T08:00', until: '2026-10-20T22:00' });

			await expect
				.element(testPage.getByRole('link', { name: 'The Until time must be after the From time' }))
				.toHaveAttribute('href', '#coverage-gap-ends');
			await expect.element(testPage.getByLabelText('Until', { exact: true })).toHaveAttribute('aria-invalid', 'true');
			expect(posted).toHaveLength(0);
		});

		it('puts each field the BFF refuses against its own field, in field order', async () => {
			await setupGapForm((path, init) =>
				path === gapsPath && init?.method === 'POST'
					? jsonResponse(
							{
								code: 'invalid_argument',
								message: 'This time could not be saved.',
								// Go writes a map's keys sorted, which is not the page's order.
								details: {
									endsAt: 'The Until time must be after the From time',
									reason: 'Keep the reason to 500 characters or fewer.',
									startsAt: "The time must fall inside this birth's on-call days."
								}
							},
							400
						)
					: undefined
			);

			await submitGap({ staff: 'Bo Ng', from: '2026-10-20T22:00', until: '2026-10-21T08:00' });

			await expect.element(testPage.getByRole('link', { name: 'The Until time must be after the From time' })).toBeVisible();
			expect(summaryLinks()).toEqual([
				["The time must fall inside this birth's on-call days.", '#coverage-gap-starts'],
				['The Until time must be after the From time', '#coverage-gap-ends'],
				['Keep the reason to 500 characters or fewer.', '#coverage-gap-reason']
			]);
		});

		it('says a refusal that names no field in the summary, with no link', async () => {
			await setupGapForm((path, init) =>
				path === gapsPath && init?.method === 'POST'
					? jsonResponse(
							{
								code: 'failed_precondition',
								message: 'Care has ended on this birth, so there is no on-call window to add a time a Doula cannot be reached in.'
							},
							409
						)
					: undefined
			);

			await submitGap({ staff: 'Bo Ng', from: '2026-10-20T22:00', until: '2026-10-21T08:00' });

			await expect
				.element(
					testPage
						.getByRole('alert')
						.getByText('Care has ended on this birth, so there is no on-call window to add a time a Doula cannot be reached in.')
				)
				.toBeVisible();
			expect(summaryLinks()).toEqual([]);
		});
	});

	it('clears a gap when the doula can be reached again', async () => {
		const cleared: string[] = [];
		await setupAway((path, init) => {
			if (init?.method === 'DELETE') {
				cleared.push(path);
				return jsonResponse(undefined, 204);
			}
			return;
		});

		const clear = button(/^Clear when .+ cannot be reached, from /).first();
		await expect.element(clear).toHaveAccessibleName(/when Persephone Vandermeulen-Achterberg, CD\(DONA\) cannot be reached/);
		await clear.click();
		expect(cleared).toEqual([]);
		await expect.element(testPage.getByRole('heading', { name: 'Clear this time a Doula cannot be reached?' })).toHaveFocus();
		await button('Clear it').click();

		await vi.waitFor(() => expect(cleared).toEqual([`${gapsPath}/gap-1`]));
		await expect
			.element(testPage.getByText('Persephone Vandermeulen-Achterberg, CD(DONA) can be reached again.'))
			.toBeVisible();
	});

	it('says why a gap was not cleared', async () => {
		await setupAway((path, init) =>
			init?.method === 'DELETE'
				? jsonResponse({ code: 'permission_denied', message: 'You cannot clear this gap.' }, 403)
				: undefined
		);

		await button(/^Clear when .+ cannot be reached, from /).first().click();
		await button('Clear it').click();

		await expect.element(testPage.getByText('You cannot clear this gap.')).toBeVisible();
		await expect.element(button('Clear it')).toBeVisible();
	});

	it('sends nothing when Cancel closes the Clear question, and hands focus back to Clear', async () => {
		const sent: string[] = [];
		await setupAway((path, init) => {
			if (init?.method === 'DELETE') sent.push(path);
			return;
		});
		const clear = button(/^Clear when .+ cannot be reached, from /).first();

		await clear.click();
		await button('Cancel').click();

		await expect.element(clear).toHaveFocus();
		expect(button('Clear it').query()).toBeNull();
		expect(sent).toEqual([]);
	});

	describe('Time away', () => {
		it('opens on the recorded times, with the form behind its own act', async () => {
			await setupAway();

			await expect.element(recordGapOpener()).toBeVisible();
			expect(button('Record this time').query()).toBeNull();
		});

		it('closes the form blank on Cancel, back to the list', async () => {
			await setupGapForm();
			await gapStaffField().selectOptions('Bo Ng');

			await button('Cancel').click();
			await expect.element(recordGapOpener()).toBeVisible();
			await recordGapOpener().click();

			await expect.element(gapStaffField()).toHaveValue('');
		});

		it('hands back to the list when Cancel closes a gap’s form', async () => {
			await setupAway();
			await gapChange().click();

			await button('Cancel').click();

			await expect.element(gapChange()).toBeVisible();
		});

		it('opens the form at once where nobody has recorded a gap', async () => {
			await setupAway(answer({ ...onCallPanel, gaps: [] }));

			await expect.element(gapStaffField()).toBeVisible();
		});

		it('says no times are recorded to a Doula who may not record one', async () => {
			await setupAway(answer({ ...onCallPanel, gaps: [] }), asDoulaData());

			await expect.element(testPage.getByRole('heading', { name: 'Add time away' })).toBeVisible();
		});
	});

	describe('Change days', () => {
		it('lists each Doula with her days, and her Change opens the days form', async () => {
			await setupDays();

			await expect
				.element(daysChange('Persephone Vandermeulen-Achterberg, CD(DONA)'))
				.toHaveAccessibleName(/Change days for Persephone/);
			await daysChange('Bo Ng').click();

			await expect.element(testPage.getByLabelText('First day on call')).toHaveValue('2026-10-31');
			await expect.element(testPage.getByLabelText('Last day on call')).toHaveValue('');
		});

		it('puts focus on the heading of a Doula’s days form, and Cancel hands back the list', async () => {
			await setupDays();
			await daysChange('Bo Ng').click();

			await expect.element(testPage.getByRole('heading', { name: 'Change Bo Ng\'s on-call days' })).toBeVisible();
			await testPage.getByLabelText('First day on call').fill('2026-10-20');
			await button('Cancel').click();

			await expect.element(daysChange('Bo Ng')).toBeVisible();
			await daysChange('Bo Ng').click();
			await expect.element(testPage.getByLabelText('First day on call')).toHaveValue('2026-10-31');
		});

		it('states one doula’s own on-call days, sends only hers, and says it is saved', async () => {
			const puts: { path: string; body: unknown }[] = [];
			await setupDays((path, init) => {
				if (path.includes('/attachments/') && init?.method === 'PUT') {
					puts.push({ path, body: sentBody(init) });
					return jsonResponse({ from: '2026-10-20' });
				}
				return;
			});

			await daysChange('Bo Ng').click();
			await testPage.getByLabelText('First day on call').fill('2026-10-20');
			await button('Save on-call days').click();

			await vi.waitFor(() => expect(puts).toHaveLength(1));
			expect(defined(puts[0]).path).toContain('/attachments/staff-2/on-call');
			expect(defined(puts[0]).body).toEqual({ from: '2026-10-20', to: undefined });
			await expect.element(testPage.getByText('The on-call days for Bo Ng are saved.')).toBeVisible();
			expect(testPage.getByLabelText('First day on call').query()).toBeNull();
		});

		it('keeps the dates open beside the refusal when the days are not saved', async () => {
			await setupDays((path, init) =>
				path.includes('/attachments/') && init?.method === 'PUT'
					? jsonResponse({ code: 'invalid_argument', message: 'The first day must be inside the window.' }, 400)
					: undefined
			);

			await daysChange('Bo Ng').click();
			await button('Save on-call days').click();

			await expect.element(testPage.getByText('The first day must be inside the window.')).toBeVisible();
			await expect.element(testPage.getByLabelText('First day on call')).toBeVisible();
		});

		it('goes straight to the form where one Doula is on the birth', async () => {
			await setupDays(answer({ ...onCallPanel, doulas: [onCallPanel.doulas[0]] }));

			await expect.element(testPage.getByLabelText('First day on call')).toBeVisible();
		});
	});

	it('draws a Doula who is not an Owner or an Admin no Change days, and Change and Clear only on her own gap', async () => {
		await setupAway(undefined, asDoulaData());

		expect(button('Change days').query()).toBeNull();
		// The fixture's reader is staff-1: gap-1 is hers, gap-2 is Bo Ng's.
		expect(button(/^Change when .+ cannot be reached, from /).elements()).toHaveLength(1);
		expect(button(/^Clear when .+ cannot be reached, from /).elements()).toHaveLength(1);
		await expect.element(gapChange()).toHaveAccessibleName(/when Persephone Vandermeulen-Achterberg, CD\(DONA\) cannot be reached/);
	});

	it('does not ask a Doula who is not an Owner or an Admin to choose a Doula, and records the gap as hers', async () => {
		const posted: RequestInit[] = [];
		await setupGapForm((path, init) => {
			if (path === gapsPath && init?.method === 'POST') {
				posted.push(init);
				return jsonResponse({ id: 'gap-3' }, 201);
			}
			return;
		}, asDoulaData());

		expect(gapStaffField().query()).toBeNull();
		await testPage.getByLabelText('From', { exact: true }).fill('2026-10-20T22:00');
		await testPage.getByLabelText('Until', { exact: true }).fill('2026-10-21T08:00');
		await button('Record this time').click();

		await vi.waitFor(() => expect(posted).toHaveLength(1));
		expect(sentBody(posted[0]).staffId).toBe('staff-1');
	});

	it('says plainly why a birth has no window, rather than drawing an empty one', async () => {
		await setupOnCall(
			answer({
				noWindowReason: 'no_due_date',
				rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14, overridden: false, practice: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 } },
				doulas: [],
				gaps: []
			})
		);

		await expect.element(testPage.getByText('Add a due date to see on-call days.')).toBeVisible();
	});

	// #2220: after a loss the BFF answers ended_before_start, and the page
	// read on the morning after names no baby and no window that never was.
	it('says the pregnancy ended, and names no window, when it ended before the window', async () => {
		await setupOnCall(
			answer({
				noWindowReason: 'ended_before_start',
				rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14, overridden: false, practice: { startRule: 'gestational_week', startWeek: 37, graceDays: 14 } },
				doulas: [{ staffId: 'doula-1', name: 'Maya Okonkwo', openVisits: 0 }],
				gaps: []
			})
		);

		await expect.element(testPage.getByText('The pregnancy ended before on call would have started.')).toBeVisible();
		expect(testPage.getByText(/this window/).elements()).toHaveLength(0);
	});

	describe('a birth with no Doula on it', () => {
		it('offers a Doula who may put herself on a link that puts her on with one press', async () => {
			await setupOnCall(nobodyOn, asDoulaData());

			await testPage.getByRole('link', { name: 'Add yourself' }).click();

			await expect
				.poll(() => apiFetchWithSession.mock.calls.some(([path]) => String(path).endsWith('/attachments/me')))
				.toBe(true);
		});

		it('offers a reader who cannot put a Doula on the birth no link', async () => {
			await setupOnCall(nobodyOn, { ...asDoulaData(), canAttachSelf: false });

			await expect.element(testPage.getByLabelText('On call').getByText('No Doula')).toBeVisible();
			expect(testPage.getByRole('link', { name: /on this birth/ }).elements()).toHaveLength(0);
		});
	});

	it('reports a section it could not read, rather than rendering nothing', async () => {
		await setupOnCall((path) => (path.endsWith('/on-call') ? jsonResponse('engagement not found', 404) : undefined));

		await expect.element(testPage.getByText('We could not load who is on call.')).toBeVisible();
	});

	// #3028, ADR-0077: nobody tonight with a gap behind it leads the page,
	// with the Doulas who could take it and the act that fixes it.
	describe('tonight, with nobody on call and a gap behind it', () => {
		const doulas = [
			{ staffId: 'staff-1', name: 'Priya Raman', onCallFrom: '2026-10-09', onCallTo: '2026-11-20', otherBirthsTonight: 0 },
			{ staffId: 'staff-2', name: 'Bethany Kroll', onCallFrom: '2026-10-09', onCallTo: '2026-11-20', otherBirthsTonight: 2 },
			{ staffId: 'staff-3', name: 'Cora Lin', onCallFrom: '2026-10-09', onCallTo: '2026-11-20', otherBirthsTonight: 1 },
			{ staffId: 'staff-4', name: 'Dana Ortiz', onCallFrom: '2026-10-09', onCallTo: '2026-11-20', otherBirthsTonight: 0 }
		];
		const openGap = {
			id: 'gap-9',
			engagementId: 'engagement-1',
			staffId: 'staff-1',
			staffName: 'Priya Raman',
			startsAt: '2026-11-14T10:00:00Z',
			endsAt: '2026-11-15T10:00:00Z',
			reason: 'Away'
		};
		const covered = { ...openGap, coveringStaffId: 'staff-3', coveringStaffName: 'Cora Lin' };
		const nobody = {
			...onCallPanel,
			window: { start: '2026-10-09', end: '2026-11-20' },
			doulas,
			gaps: [openGap],
			tonight: { holders: [], isNobody: true }
		};

		it('leads the page with the time and a row for each Doula on the birth who could take it', async () => {
			await setupOnCall(answer(nobody));

			await expect.element(testPage.getByRole('heading', { name: 'Nobody on call' })).toBeVisible();
			await expect.element(testPage.getByText('Until Sun Nov 15, 5:00am')).toBeVisible();
			await expect.element(testPage.getByText('On this birth already')).toBeVisible();
			await expect.element(testPage.getByText('On this birth, 1 other birth today')).toBeVisible();
			await expect.element(putOnCall('Dana Ortiz')).toBeVisible();
			expect(putOnCall('Priya Raman').query()).toBeNull();
		});

		it('draws one primary, on the first row', async () => {
			await setupOnCall(answer(nobody));

			await expect.element(putOnCall('Dana Ortiz')).toBeVisible();
			expect(
				[putOnCall('Dana Ortiz'), putOnCall('Cora Lin'), putOnCall('Bethany Kroll')].map((each) =>
					each.element().classList.contains('primary')
				)
			).toEqual([true, false, false]);
		});

		it('names the Doula as cover in one request for that gap, then reads the answer again', async () => {
			const puts: { path: string; body: Record<string, unknown> }[] = [];
			let isSaved = false;
			await setupOnCall((path, init) => {
				if (init?.method === 'PUT' && path === `${gapsPath}/gap-9`) {
					puts.push({ path, body: sentBody(init) });
					isSaved = true;
					return jsonResponse(covered);
				}
				return answer(
					isSaved
						? {
								...nobody,
								gaps: [covered],
								tonight: { holders: [{ staffId: 'staff-3', name: 'Cora Lin', coveringFor: 'Priya Raman' }], isNobody: false }
							}
						: nobody
				)(path);
			});

			await putOnCall('Cora Lin').click();

			await vi.waitFor(() => expect(puts).toHaveLength(1));
			expect(defined(puts[0]).body).toMatchObject({ staffId: 'staff-1', coveringStaffId: 'staff-3', reason: 'Away' });
			await expect.element(testPage.getByText(/Cora Lin covers for Priya Raman until /)).toBeVisible();
			expect(testPage.getByRole('heading', { name: 'Nobody on call' }).query()).toBeNull();
		});

		it('says why when the cover could not be named, and keeps the rows', async () => {
			await setupOnCall((path, init) =>
				init?.method === 'PUT' ? jsonResponse({ code: 'invalid_argument', message: 'That Doula cannot cover.' }, 400) : answer(nobody)(path)
			);

			await putOnCall('Dana Ortiz').click();

			await expect.element(testPage.getByText('That Doula cannot cover.')).toBeVisible();
			await expect.element(putOnCall('Dana Ortiz')).toBeVisible();
		});

		it('leaves out a Doula who is out herself tonight', async () => {
			const alsoOut = { ...openGap, id: 'gap-10', staffId: 'staff-2', staffName: 'Bethany Kroll' };
			await setupOnCall(answer({ ...nobody, gaps: [openGap, alsoOut] }));

			await expect.element(putOnCall('Dana Ortiz')).toBeVisible();
			expect(putOnCall('Bethany Kroll').query()).toBeNull();
			expect(putOnCall('Priya Raman').query()).toBeNull();
		});

		it('offers a Doula no row, and tells her the Owners and Admins know', async () => {
			await setupOnCall(answer(nobody), asDoulaData());

			await expect.element(testPage.getByText('Every Owner and Admin has been told.')).toBeVisible();
			expect(putOnCall('Dana Ortiz').query()).toBeNull();
		});

		it('does not say the Owners and Admins have been told to an Owner', async () => {
			await setupOnCall(answer(nobody));

			expect(testPage.getByText('Every Owner and Admin has been told.').elements()).toHaveLength(0);
		});

		it('draws no section, and no row, when somebody is on call', async () => {
			await setupOnCall(
				answer({ ...nobody, gaps: [covered], tonight: { holders: [{ staffId: 'staff-3', name: 'Cora Lin', coveringFor: 'Priya Raman' }], isNobody: false } })
			);

			expect(testPage.getByRole('heading', { name: 'Nobody on call' }).query()).toBeNull();
			expect(testPage.getByRole('button', { name: /^Add, / }).elements()).toHaveLength(0);
		});
	});
});
