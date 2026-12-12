/*
 * #1093's section on a birth's own page: who is on call for it, each
 * doula's own days, and the times somebody cannot be reached. The
 * roster answers "who is on call tonight" across the Practice; this
 * answers it for one birth, and is where a person changes it.
 */
// jscpd:ignore-start -- the sibling Engagement specs' import list
import type { ComponentProps } from 'svelte';
import { page as testPage, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import '#lib/styles/app.css';
import Page from './EngagementScreen.svelte';
import { toApiResponder, toPageState } from '../../../../routeFixture.js';
import { asDoula, detail as fixtureDetail, fixture, onCallPanel, session } from './page.fixture.js';
// jscpd:ignore-end
import { pageState } from '#testing/routePage.js';
import { followTheRecordAddress, openSection } from '#testing/recordAddress.svelte.js';
import { goto } from '$app/navigation';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('$app/navigation', () => ({ goto: vi.fn(), afterNavigate: vi.fn() }));
followTheRecordAddress(goto);

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({
	apiFetchWithSession,
	apiBaseURL: () => ''
}));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const nobodyOn = (path: string) =>
	path.endsWith('/on-call') && !path.includes('coverage')
		? jsonResponse({
				noWindowReason: 'nobody_attached',
				rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14, overridden: false },
				doulas: [],
				gaps: []
			})
		: undefined;

const nobodyTonight = (path: string) =>
	path.endsWith('/on-call') && !path.includes('coverage')
		? jsonResponse({ ...onCallPanel, tonight: { holders: [], isNobody: true } })
		: undefined;

const answer = (panel: unknown) => (path: string) =>
	path.endsWith('/on-call') && !path.includes('coverage') ? jsonResponse(panel) : undefined;
const coverButtons = () =>
	testPage
		.getByRole('button')
		.elements()
		.filter((button) => /Put .* on call until/.test(button.textContent));

const gapsPath ='/api/practices/practice-1/engagements/engagement-1/coverage-gaps';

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
	data?: ComponentProps<typeof Page>['data']
) {
	await testPage.viewport(1440, 900);
	const respond = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		const answer = extra(path, init);
		return answer ? Promise.resolve(answer) : respond(path);
	});
	// The fixture's Engagement has its birth outcome recorded, and the section
	// is one line after an outcome (#2755): the birth these tests change days
	// and gaps on is before it.
	await render(Page, {
		data: { ...(data ?? { ...fixtureDetail, session }), birthOutcome: undefined, pregnancyEndedOn: undefined }
	});
	await openSection('On call', fixtureDetail.clientDisplayName);
}

// Details holds Changes of its own, so the section's are asked for inside
// its region.
const sectionButtons = (name: string | RegExp) =>
	testPage.getByRole('region', { name: 'On call' }).getByRole('button', { name, exact: typeof name === 'string' });
// The Doulas' days are "Change days", one for each of the fixture's two
// Doulas; a gap's own act is "Change" (#3028).
const onCallChanges = () => sectionButtons(/^Change when .+ cannot be reached, from /);
const daysChange = (index: number) => sectionButtons(/^Change days for /).nth(index);
const gapChange = (index: number) => onCallChanges().nth(index);
const recordGapOpener = () => testPage.getByRole('button', { name: 'Add a time a Doula cannot be reached' });

/**
 * The page as setupOnCall renders it, with the gap form opened (#2042).
 */
async function setupGapForm(extra?: (path: string, init?: RequestInit) => Response | undefined) {
	await setupOnCall(extra);
	await recordGapOpener().click();
}

const gapStaffField = () => testPage.getByRole('combobox', { name: 'Doula who cannot be reached' });
const coveringField = () => testPage.getByRole('combobox', { name: 'Who is covering' });
const optionNames = (select: ReturnType<typeof testPage.getByRole>) =>
	select
		.getByRole('option')
		.elements()
		.map((option) => option.textContent.trim());
// The error summary's links, as [words, href], in the order it lists them.
const summaryLinks = () =>
	testPage
		.getByRole('alert')
		.getByRole('link')
		.elements()
		.map((link) => [link.textContent.trim(), link.getAttribute('href')]);

async function setupGapFormRecordingPosts(also: (path: string) => Response | undefined = () => {}) {
	const posted: RequestInit[] = [];
	await setupGapForm((path, init) => {
		if (path === gapsPath && init?.method === 'POST') {
			posted.push(init);
			return jsonResponse({ id: 'gap-3' }, 201);
		}
		return also(path);
	});
	return posted;
}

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
	const onCallWithoutBo = { ...onCallPanel, doulas: [onCallPanel.doulas[0]!] };

	function onCallFor(hasVisitBeenSaved: () => boolean) {
		return (path: string, init?: RequestInit) => {
			if (path.endsWith('/on-call')) return jsonResponse(hasVisitBeenSaved() ? onCallPanel : onCallWithoutBo);
			if (init?.method === 'POST' && path.endsWith('/visits')) {
				return jsonResponse({ visitId: 'visit-3', staffId: 'staff-2' }, 201);
			}
			return;
		};
	}

	it('lists the Doula a saved Visit attaches, without a reload', async () => {
		let isSaved = false;
		const answer = onCallFor(() => isSaved);
		await setupOnCall((path, init) => {
			const response = answer(path, init);
			if (init?.method === 'POST' && path.endsWith('/visits')) isSaved = true;
			return response;
		});
		await expect.element(testPage.getByRole('region', { name: 'On call' })).toBeVisible();
		expect(testPage.getByText('On call Sat Oct 31 to Fri Nov 13').elements()).toHaveLength(0);

		await openSection('Visits', fixtureDetail.clientDisplayName);
		await testPage.getByRole('button', { name: 'Add a Visit' }).click();
		await testPage.getByLabelText('Who is this Visit for?').selectOptions('Jordan Reyes');
		await testPage.getByRole('button', { name: 'Save Visit' }).click();

		await openSection('On call', fixtureDetail.clientDisplayName);
		await expect
			.element(testPage.getByRole('region', { name: 'On call' }).getByText('On call Sat Oct 31 to Fri Nov 13'))
			.toBeVisible();
	});

	it('lists the Doula a reassigned Visit attaches, without a reload', async () => {
		let isSaved = false;
		await setupOnCall((path, init) => {
			if (path.endsWith('/on-call')) return jsonResponse(isSaved ? onCallPanel : onCallWithoutBo);
			if (init?.method === 'PATCH' && path.includes('/visits/')) {
				isSaved = true;
				return jsonResponse({});
			}
			return;
		});
		await expect.element(testPage.getByRole('region', { name: 'On call' })).toBeVisible();

		await openSection('Visits', fixtureDetail.clientDisplayName);
		await testPage.getByRole('button', { name: 'Reassign' }).first().click();
		await testPage.getByLabelText('Who takes this Visit instead?').selectOptions('Jordan Reyes');
		await testPage.getByRole('button', { name: 'Reassign the Visit', exact: true }).click();

		await openSection('On call', fixtureDetail.clientDisplayName);
		await expect
			.element(testPage.getByRole('region', { name: 'On call' }).getByText('On call Sat Oct 31 to Fri Nov 13'))
			.toBeVisible();
	});
});

describe('the on-call section on a birth (#1093)', () => {
	it('says who is on call for which part of the window, and the rule once', async () => {
		await setupOnCall();

		await expect.element(testPage.getByText('On call from 37 weeks.')).toBeVisible();		await expect.element(testPage.getByText(/On call Sat Oct 31 to Fri Nov 13/)).toBeVisible();
	});

	it('says who is on call tonight, and who she is covering for', async () => {
		await setupOnCall((path) =>
			path.endsWith('/on-call')
				? jsonResponse({
						...onCallPanel,
						tonight: {
							holders: [{ staffId: 'staff-2', name: 'Lena Vasquez', coveringFor: 'Marisol Terrazas' }],
							isNobody: false
						}
					})
				: undefined
		);

		await expect
			.element(testPage.getByText('Lena Vasquez is on call tonight, covering for Marisol Terrazas.'))
			.toBeVisible();
	});

	it('shows a gap nobody is covering as the hole it is, beside one somebody is covering', async () => {
		await setupOnCall();

		await expect.element(testPage.getByText('Nobody covering')).toBeVisible();
		await expect
			.element(testPage.getByText('Persephone Vandermeulen-Achterberg, CD(DONA) covering'))
			.toBeVisible();
	});

	it('draws a gap’s times with their clock, in the Practice’s zone', async () => {
		await setupOnCall();

		await expect
			.element(testPage.getByRole('region', { name: 'On call' }).getByText('Sat Oct 17, 6:00pm', { exact: false }))
			.toBeVisible();
	});

	it('changes a gap: opens the form filled and saves it with a PUT to that gap', async () => {
		const puts: { path: string; body: Record<string, unknown> }[] = [];
		await setupOnCall((path, init) => {
			if (init?.method === 'PUT' && path.startsWith(gapsPath)) {
				puts.push({ path, body: JSON.parse(String(init.body)) });
				return jsonResponse({ id: 'gap-1' });
			}
			return;
		});

		await gapChange(0).click();

		await expect.element(gapStaffField()).toHaveValue('staff-1');
		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveValue('2026-10-17T18:00');
		await expect.element(testPage.getByLabelText('Until', { exact: true })).toHaveValue('2026-10-18T06:00');
		await coveringField().selectOptions('Bo Ng');
		await testPage.getByRole('button', { name: 'Save this time' }).click();

		await vi.waitFor(() => expect(puts).toHaveLength(1));
		expect(puts[0]!.path).toBe(`${gapsPath}/gap-1`);
		expect(puts[0]!.body.coveringStaffId).toBe('staff-2');
		await expect.element(testPage.getByText(/cannot be reached is changed\./)).toBeVisible();
	});

	it('records a gap for a doula on the birth, and reads the section back', async () => {
		const posted = await setupGapFormRecordingPosts();

		await submitGap({ staff: 'Bo Ng', from: '2026-10-20T22:00', until: '2026-10-21T08:00', reason: 'Away overnight' });

		await vi.waitFor(() => expect(posted).toHaveLength(1));
		const body = JSON.parse(String(posted[0]!.body));
		expect(body.staffId).toBe(onCallPanel.doulas[1]!.staffId);
		expect(body.reason).toBe('Away overnight');
		expect(body.coveringStaffId).toBeUndefined();
		// Back to the rows with what it did, and blank again for the next
		// gap, with nobody chosen.
		await expect.element(testPage.getByText('The time Bo Ng cannot be reached is recorded.')).toBeVisible();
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

			// An option in a closed <select> is not drawn, so it is counted
			// rather than asked whether it is visible.
			await vi.waitFor(() =>
				expect(optionNames(coveringField())).toEqual(['Nobody yet', 'Persephone Vandermeulen-Achterberg, CD(DONA)'])
			);
		});

		it('says nobody can cover, and draws no selects, when nobody else is on the birth', async () => {
			const alone = { ...onCallPanel, doulas: [onCallPanel.doulas[0]!], gaps: [] };
			await setupGapForm((path) =>
				path.endsWith('/on-call') && !path.includes('coverage') ? jsonResponse(alone) : undefined
			);

			await expect
				.element(testPage.getByText('Nobody else is on this birth yet, so nobody can cover.'))
				.toBeVisible();
			await expect.element(testPage.getByRole('link', { name: 'Put another Doula on this birth' })).toBeVisible();
			expect(coveringField().query()).toBeNull();
			expect(gapStaffField().query()).toBeNull();
		});

		it('records the gap for the one Doula on the birth without asking which', async () => {
			const alone = { ...onCallPanel, doulas: [onCallPanel.doulas[0]!], gaps: [] };
			const posted = await setupGapFormRecordingPosts((path) =>
				path.endsWith('/on-call') && !path.includes('coverage') ? jsonResponse(alone) : undefined
			);

			await submitGap({ from: '2026-10-20T22:00', until: '2026-10-21T08:00' });

			await vi.waitFor(() => expect(posted).toHaveLength(1));
			expect(JSON.parse(posted[0]!.body as string)).toMatchObject({ staffId: onCallPanel.doulas[0]!.staffId });
		});

		it('offers an Owner or Admin the way to put another Doula on a birth nobody is on call for', async () => {
			await setupOnCall(nobodyTonight);

			await testPage.getByRole('button', { name: 'Put another Doula on this birth' }).click();

			await expect.element(testPage.getByRole('dialog', { name: 'Doulas on this work' })).toBeVisible();
		});

		it('tells a Doula who cannot put another Doula on the birth, in the form', async () => {
			await setupOnCall(undefined, asDoula.props!.data as ComponentProps<typeof Page>['data']);
			await recordGapOpener().click();

			expect(testPage.getByRole('button', { name: 'Put another Doula on this birth' }).elements()).toHaveLength(0);
		});

		it('does not say every Owner and Admin is told to the Practice\'s only Owner and Admin', async () => {
			await setupOnCall(undefined, {
				...fixtureDetail,
				session: { ...session, roles: ['owner', 'admin', 'doula'], hasOtherOwnerOrAdmin: false }
			});
			await recordGapOpener().click();

			await expect
				.element(testPage.getByText('Leave this unanswered where nobody is covering yet. Only a Doula on this birth can cover.'))
				.toBeVisible();
		});

		it('says only you can read the reason where nobody else is on Staff (#3152)', async () => {
			await setupOnCall(undefined, { ...fixtureDetail, session: { ...session, hasOtherStaff: false } });
			await recordGapOpener().click();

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
			await expect
				.element(testPage.getByLabelText('From', { exact: true }))
				.toHaveAttribute('aria-invalid', 'true');
			await expect
				.element(testPage.getByLabelText('Until', { exact: true }))
				.toHaveAttribute('aria-invalid', 'true');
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
			await expect
				.element(testPage.getByLabelText('Until', { exact: true }))
				.toHaveAttribute('aria-invalid', 'true');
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
		await setupOnCall((path, init) => {
			if (init?.method === 'DELETE') {
				cleared.push(path);
				return jsonResponse(undefined, 204);
			}
			return;
		});

		// Each Clear is described by whose gap it ends; the fixture's first
		// gap is Persephone's.
		const clear = testPage.getByRole('button', { name: /^Clear when .+ cannot be reached, from / }).first();
		await expect.element(clear).toHaveAccessibleDescription(/when Persephone Vandermeulen-Achterberg, CD\(DONA\) cannot be reached/);
		await clear.click();
		expect(cleared).toEqual([]);
		await expect.element(testPage.getByRole('heading', { name: 'Clear this time a Doula cannot be reached?' })).toHaveFocus();
		await testPage.getByRole('button', { name: 'Clear it' }).click();

		await vi.waitFor(() => expect(cleared).toEqual([`${gapsPath}/gap-1`]));
		await expect
			.element(testPage.getByText('Persephone Vandermeulen-Achterberg, CD(DONA) can be reached again.'))
			.toBeVisible();
	});

	it('says why a gap was not cleared', async () => {
		await setupOnCall((path, init) =>
			init?.method === 'DELETE'
				? jsonResponse({ code: 'permission_denied', message: 'You cannot clear this gap.' }, 403)
				: undefined
		);

		await testPage.getByRole('button', { name: /^Clear when .+ cannot be reached, from / }).first().click();
		await testPage.getByRole('button', { name: 'Clear it' }).click();

		await expect.element(testPage.getByText('You cannot clear this gap.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Clear it' })).toBeVisible();
	});

	it('sends nothing when Cancel or Escape closes the Clear question, and hands focus back to Clear', async () => {
		const sent: string[] = [];
		await setupOnCall((path, init) => {
			if (init?.method === 'DELETE') sent.push(path);
			return;
		});
		const clear = testPage.getByRole('button', { name: /^Clear when .+ cannot be reached, from / }).first();

		await clear.click();
		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(clear).toHaveFocus();
		expect(testPage.getByRole('button', { name: 'Clear it' }).query()).toBeNull();
		expect(sent).toEqual([]);
	});

	// #2042: the section is rows with one action each, and a form only
	// when asked, so it never holds more than one primary.
	describe('one action per row', () => {
		it('opens with no form and no primary, only the rows and their actions', async () => {
			await setupOnCall();

			await expect.element(recordGapOpener()).toBeVisible();
			expect(testPage.getByRole('button', { name: 'Record this time' }).query()).toBeNull();
			expect(testPage.getByLabelText('First day on call').query()).toBeNull();
			await expect
				.element(daysChange(0))
				.toHaveAccessibleDescription(/on-call days for Persephone/);
		});

		it('opens one Doula’s two dates under her row, and closes them again', async () => {
			await setupOnCall();
			const change = daysChange(1);

			await change.click();

			await expect.element(change).toHaveAttribute('aria-expanded', 'true');
			await expect.element(testPage.getByLabelText('First day on call')).toHaveValue('2026-10-31');
			await expect.element(testPage.getByLabelText('Last day on call')).toHaveValue('');

			await change.click();

			expect(testPage.getByLabelText('First day on call').query()).toBeNull();
		});

		it('closes the gap form when a Change opens, so one form is open at a time', async () => {
			await setupGapForm();

			await daysChange(0).click();

			expect(testPage.getByRole('button', { name: 'Record this time' }).query()).toBeNull();
			await expect.element(recordGapOpener()).toBeVisible();
		});

		it('puts focus on the form’s heading when the gap form opens, and closes it on Escape', async () => {
			await setupGapForm();

			await expect.element(testPage.getByRole('heading', { name: 'Add a time a Doula cannot be reached' })).toHaveFocus();
			await userEvent.keyboard('{Escape}');

			await expect.element(recordGapOpener()).toHaveFocus();
			expect(testPage.getByRole('button', { name: 'Record this time' }).query()).toBeNull();
		});

		it('puts focus on the heading of a gap’s form, and Escape hands it back to that gap’s Change', async () => {
			await setupOnCall();
			await gapChange(0).click();

			await expect.element(testPage.getByRole('heading', { name: 'Change when a Doula cannot be reached' })).toHaveFocus();
			await userEvent.keyboard('{Escape}');

			await expect.element(gapChange(0)).toHaveFocus();
			expect(testPage.getByRole('button', { name: 'Save this time' }).query()).toBeNull();
		});

		it('puts focus on the heading of a Doula’s days form, and Cancel hands it back to her Change days', async () => {
			await setupOnCall();
			await daysChange(1).click();

			await expect.element(testPage.getByRole('heading', { name: 'Change Bo Ng\'s on-call days' })).toHaveFocus();
			await testPage.getByLabelText('First day on call').fill('2026-10-20');
			await testPage.getByRole('button', { name: 'Cancel' }).click();

			await expect.element(daysChange(1)).toHaveFocus();
			expect(testPage.getByLabelText('First day on call').query()).toBeNull();
		});

		it('shows the saved days again after a typed date is abandoned by Cancel or by pressing Change again', async () => {
			await setupOnCall();
			await daysChange(1).click();
			await testPage.getByLabelText('First day on call').fill('2026-10-20');
			await testPage.getByRole('button', { name: 'Cancel' }).click();

			await daysChange(1).click();
			await expect.element(testPage.getByLabelText('First day on call')).toHaveValue('2026-10-31');

			await testPage.getByLabelText('First day on call').fill('2026-10-21');
			await daysChange(1).click();
			await daysChange(1).click();
			await expect.element(testPage.getByLabelText('First day on call')).toHaveValue('2026-10-31');
		});

		it('closes a Doula’s days form on Escape and hands focus back to her Change days', async () => {
			await setupOnCall();
			await daysChange(0).click();

			await userEvent.keyboard('{Escape}');

			await expect.element(daysChange(0)).toHaveFocus();
			expect(testPage.getByLabelText('First day on call').query()).toBeNull();
		});

		it('closes the gap form blank on Cancel', async () => {
			await setupGapForm();
			await gapStaffField().selectOptions('Bo Ng');

			await testPage.getByRole('button', { name: 'Cancel' }).click();
			// #2103: back on the opener, not on the page.
			await expect.element(recordGapOpener()).toHaveFocus();
			await recordGapOpener().click();

			await expect.element(gapStaffField()).toHaveValue('');
		});

		it('hands focus back to the row’s own Change when Cancel closes a gap’s form', async () => {
			await setupOnCall();
			await gapChange(0).click();

			await testPage.getByRole('button', { name: 'Cancel' }).click();

			await expect.element(gapChange(0)).toHaveFocus();
		});

		it('offers the gap form from the empty state where nobody has recorded a gap', async () => {
			await setupOnCall((path) =>
				path.endsWith('/on-call') ? jsonResponse({ ...onCallPanel, gaps: [] }) : undefined
			);

			await expect
				.element(testPage.getByText('No times recorded yet.'))
				.toBeVisible();
			await recordGapOpener().click();

			await expect.element(gapStaffField()).toBeVisible();
		});
	});

	it('states one doula’s own on-call days, sends only hers, and says it is saved', async () => {
		const puts: { path: string; body: unknown }[] = [];
		await setupOnCall((path, init) => {
			if (path.includes('/attachments/') && init?.method === 'PUT') {
				puts.push({ path, body: JSON.parse(String(init.body)) });
				return jsonResponse({ from: '2026-10-20' });
			}
			return;
		});

		await daysChange(1).click();
		await testPage.getByLabelText('First day on call').fill('2026-10-20');
		await testPage.getByRole('button', { name: 'Save on-call days' }).click();

		await vi.waitFor(() => expect(puts).toHaveLength(1));
		expect(puts[0]!.path).toContain('/attachments/staff-2/on-call');
		expect(puts[0]!.body).toEqual({ from: '2026-10-20', to: undefined });
		await expect.element(testPage.getByText('The on-call days for Bo Ng are saved.')).toBeVisible();
		expect(testPage.getByLabelText('First day on call').query()).toBeNull();
	});

	it('keeps the dates open beside the refusal when the days are not saved', async () => {
		await setupOnCall((path, init) =>
			path.includes('/attachments/') && init?.method === 'PUT'
				? jsonResponse({ code: 'invalid_argument', message: 'The first day must be inside the window.' }, 400)
				: undefined
		);

		await daysChange(1).click();
		await testPage.getByRole('button', { name: 'Save on-call days' }).click();

		await expect.element(testPage.getByText('The first day must be inside the window.')).toBeVisible();
		await expect.element(testPage.getByLabelText('First day on call')).toBeVisible();
	});

	it('draws a Doula who is not an Owner or an Admin no Change on the days, and Change and Clear only on her own gap', async () => {
		await setupOnCall(undefined, asDoula.props!.data as ComponentProps<typeof Page>['data']);

		await expect.element(testPage.getByText(/On call Sat Oct 31 to Fri Nov 13/)).toBeVisible();
		// The fixture's reader is staff-1: gap-1 is hers, gap-2 is Bo Ng's.
		expect(onCallChanges().elements()).toHaveLength(1);
		expect(testPage.getByRole('button', { name: /^Clear when .+ cannot be reached, from / }).elements()).toHaveLength(1);
		await expect.element(onCallChanges().first()).toHaveAccessibleDescription(/when Persephone Vandermeulen-Achterberg, CD\(DONA\) cannot be reached/);
	});

	it('does not ask a Doula who is not an Owner or an Admin to choose a Doula, and records the gap as hers', async () => {
		const posted: RequestInit[] = [];
		await setupOnCall((path, init) => {
			if (path === gapsPath && init?.method === 'POST') {
				posted.push(init);
				return jsonResponse({ id: 'gap-3' }, 201);
			}
			return;
		}, asDoula.props!.data as ComponentProps<typeof Page>['data']);
		await recordGapOpener().click();

		expect(gapStaffField().query()).toBeNull();
		await testPage.getByLabelText('From', { exact: true }).fill('2026-10-20T22:00');
		await testPage.getByLabelText('Until', { exact: true }).fill('2026-10-21T08:00');
		await testPage.getByRole('button', { name: 'Record this time' }).click();

		await vi.waitFor(() => expect(posted).toHaveLength(1));
		expect(JSON.parse(String(posted[0]!.body)).staffId).toBe('staff-1');
	});

	it('says plainly why a birth has no window, rather than drawing an empty one', async () => {
		await setupOnCall((path) =>
			path.endsWith('/on-call') && !path.includes('coverage')
				? jsonResponse({
						noWindowReason: 'no_due_date',
						rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14, overridden: false },
						doulas: [],
						gaps: []
					})
				: undefined
		);

		await expect
			.element(testPage.getByText('No due date yet, so there are no on-call days.'))
			.toBeVisible();
	});

	// #2220: after a loss the BFF answers ended_before_start, and the page
	// read on the morning after names no baby and no window that never was.
	it('says the pregnancy ended, and names no window, when it ended before the window', async () => {
		await setupOnCall((path) =>
			path.endsWith('/on-call') && !path.includes('coverage')
				? jsonResponse({
						noWindowReason: 'ended_before_start',
						rule: { startRule: 'gestational_week', startWeek: 37, graceDays: 14, overridden: false },
						doulas: [{ staffId: 'doula-1', name: 'Maya Okonkwo', openVisits: 0 }],
						gaps: []
					})
				: undefined
		);

		await expect
			.element(testPage.getByText('The pregnancy ended before on call would have started.'))
			.toBeVisible();
		await expect.element(testPage.getByText('Not on call', { exact: true })).toBeVisible();
		expect(testPage.getByText(/this window/).elements()).toHaveLength(0);
	});

	it('says the window’s days without this year, each in a time element', async () => {
		await setupOnCall();

		const first = testPage.getByRole('region', { name: 'On call' }).getByRole('time').first();
		await expect.element(first).toHaveAttribute('datetime', '2026-10-09');
		await expect.element(first).toHaveTextContent('Fri Oct 9');
	});

	describe('a birth with no Doula on it', () => {
		it('offers a Doula who may put herself on a link that puts her on with one press', async () => {
			await setupOnCall(nobodyOn, asDoula.props!.data as ComponentProps<typeof Page>['data']);

			await testPage.getByRole('link', { name: 'Put yourself on this birth' }).click();

			await expect
				.poll(() => apiFetchWithSession.mock.calls.some(([path]) => String(path).endsWith('/attachments/me')))
				.toBe(true);
		});

		it('offers a reader who cannot put a Doula on the birth no link', async () => {
			const asDoulaData = asDoula.props!.data as ComponentProps<typeof Page>['data'];
			await setupOnCall(nobodyOn, { ...asDoulaData, canAttachSelf: false });

			await expect.element(testPage.getByText('No Doula on this work yet.')).toBeVisible();
			expect(testPage.getByRole('link', { name: /on this birth/ }).elements()).toHaveLength(0);
		});
	});

	it('reports a section it could not read, rather than rendering nothing', async () => {
		await setupOnCall((path) =>
			path.endsWith('/on-call') ? jsonResponse('engagement not found', 404) : undefined
		);

		await expect.element(testPage.getByText('We could not load who is on call.')).toBeVisible();
	});

	// #3028: nobody tonight with a gap behind it, and the acts that fix it.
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

		it('tells the Doula who is out of reach so in the second person, and keeps her own cover Buttons', async () => {
			await setupOnCall(answer(nobody), asDoula.props!.data as ComponentProps<typeof Page>['data']);

			await expect
				.element(testPage.getByText('Nobody on call now: you cannot be reached until', { exact: false }))
				.toBeVisible();
			expect(testPage.getByText(/^Priya Raman cannot be reached/).query()).toBeNull();
			expect(coverButtons()).toHaveLength(3);
		});

		it('names the Doula in the third person when the gap is a colleague’s, and draws a Doula no cover Button for it', async () => {
			const colleagues = { ...nobody, gaps: [{ ...openGap, staffId: 'staff-2', staffName: 'Bo Ng' }] };
			await setupOnCall(answer(colleagues), asDoula.props!.data as ComponentProps<typeof Page>['data']);

			await expect
				.element(testPage.getByText('Nobody on call now: Bo Ng cannot be reached until', { exact: false }))
				.toBeVisible();
			expect(coverButtons()).toHaveLength(0);
		});

		it('names each other Doula who could cover, with what else she holds tonight, and one primary', async () => {
			await setupOnCall(answer(nobody));

			await expect.element(testPage.getByText('Nobody on call now: you cannot be reached until', { exact: false })).toBeVisible();
			await expect.element(testPage.getByText('On call for 2 other births today')).toBeVisible();
			await expect.element(testPage.getByText('On call for 1 other birth today')).toBeVisible();
			await expect.element(testPage.getByText('On call for no other birth today')).toBeVisible();
			const buttons = coverButtons();
			expect(buttons.map((button) => button.textContent.trim())).toEqual([
				'Put Bethany on call until Sun Nov 15, 5:00am',
				'Put Cora on call until Sun Nov 15, 5:00am',
				'Put Dana on call until Sun Nov 15, 5:00am'
			]);
			expect(buttons.map((button) => button.className.includes('primary'))).toEqual([false, false, true]);
		});

		it('names the Doula as cover in one request for that gap, then reads the answer again', async () => {
			const puts: { path: string; body: Record<string, unknown> }[] = [];
			let isSaved = false;
			await setupOnCall((path, init) => {
				if (init?.method === 'PUT' && path === `${gapsPath}/gap-9`) {
					puts.push({ path, body: JSON.parse(String(init.body)) });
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

			await testPage.getByRole('button', { name: 'Put Cora on call until Sun Nov 15, 5:00am' }).click();

			await vi.waitFor(() => expect(puts).toHaveLength(1));
			expect(puts[0]!.body).toMatchObject({ staffId: 'staff-1', coveringStaffId: 'staff-3', reason: 'Away' });
			await expect.element(testPage.getByText('Cora Lin is on call tonight, covering for Priya Raman.')).toBeVisible();
			await expect.element(testPage.getByText(/Cora Lin covers for Priya Raman until /)).toBeVisible();
			expect(coverButtons()).toHaveLength(0);
		});

		it('says why when the cover could not be named, and keeps the Buttons', async () => {
			await setupOnCall((path, init) =>
				init?.method === 'PUT' ? jsonResponse({ code: 'invalid_argument', message: 'That Doula cannot cover.' }, 400) : answer(nobody)(path)
			);

			await testPage.getByRole('button', { name: 'Put Dana on call until Sun Nov 15, 5:00am' }).click();

			await expect.element(testPage.getByText('That Doula cannot cover.')).toBeVisible();
			expect(coverButtons()).toHaveLength(3);
		});

		it('leaves out a Doula who is out herself tonight, and draws every Button secondary while a form is open', async () => {
			const alsoOut = { ...openGap, id: 'gap-10', staffId: 'staff-2', staffName: 'Bethany Kroll' };
			await setupOnCall(answer({ ...nobody, gaps: [openGap, alsoOut] }));

			expect(coverButtons().map((button) => button.textContent.trim())).toEqual(['Put Cora on call until Sun Nov 15, 5:00am', 'Put Dana on call until Sun Nov 15, 5:00am']);
			await recordGapOpener().click();

			expect(coverButtons().some((button) => button.className.includes('primary'))).toBe(false);
		});

		it('offers a Doula the Buttons only for the gap that is hers, and tells her the Owners and Admins know', async () => {
			const asDoulaData = asDoula.props!.data as ComponentProps<typeof Page>['data'];
			await setupOnCall(answer(nobody), asDoulaData);

			expect(coverButtons()).toHaveLength(3);
			await expect.element(testPage.getByText('Every Owner and Admin has been told.')).toBeVisible();
		});

		it('tells a Doula whose own gap it is not that the Owners and Admins know, with nothing to press', async () => {
			const asDoulaData = asDoula.props!.data as ComponentProps<typeof Page>['data'];
			await setupOnCall(answer({ ...nobody, gaps: [{ ...openGap, staffId: 'staff-2', staffName: 'Bethany Kroll' }] }), asDoulaData);

			await expect.element(testPage.getByText('Every Owner and Admin has been told.')).toBeVisible();
			expect(coverButtons()).toHaveLength(0);
		});

		it('does not say the Owners and Admins have been told to an Owner', async () => {
			await setupOnCall(answer(nobody));

			expect(testPage.getByText('Every Owner and Admin has been told.').elements()).toHaveLength(0);
		});

		it('draws no Button when somebody is on call, and no told line', async () => {
			await setupOnCall(
				answer({ ...nobody, gaps: [covered], tonight: { holders: [{ staffId: 'staff-3', name: 'Cora Lin', coveringFor: 'Priya Raman' }], isNobody: false } })
			);

			expect(coverButtons()).toHaveLength(0);
			expect(testPage.getByRole('button', { name: 'Put another Doula on this birth' }).elements()).toHaveLength(0);
			await expect.element(recordGapOpener()).toBeVisible();
		});

		it('keeps the upkeep acts small and one to a row', async () => {
			await setupOnCall(answer(nobody));

			await expect.element(daysChange(0)).toBeVisible();
			expect(sectionButtons(/^Change days for /).elements()).toHaveLength(4);
			expect(sectionButtons(/^Clear when .+ cannot be reached, from /).elements()).toHaveLength(1);
			expect(sectionButtons('Add a time a Doula cannot be reached').elements()).toHaveLength(1);
		});
	});
});
