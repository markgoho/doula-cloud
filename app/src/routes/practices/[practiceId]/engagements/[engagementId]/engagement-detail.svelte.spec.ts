import { sentJson } from '#testing/sentRequests.js';
import { page as testPage, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import { findDuplicateIds } from '#lib/duplicateIds.js';
import Page from './EngagementScreen.svelte';
// Rendering `+page.svelte` directly bypasses `+layout.svelte`, the only
// place the real app calls this -- without it a layout primitive like
// `center-l`'s own `max` override sits unregistered and inert (matching
// clients-list.svelte.spec.ts's own reason for the same line). #486's own
// DataTable assertions below need the real table-view/record-view switch.
import '#lib/styles/app.css';
import { toApiResponder, toPageState } from '../../../../routeFixture.js';
import {
	contract as fixtureContract,
	contractorInvoices,
	detail as fixtureDetail,
	doulaFees,
	fixture,
	onCallPanel,
	session
} from './page.fixture.js';
import { REMIND_WITHHELD_WORDS, type Contract, type RemindWithheld } from '#lib/contract.js';
import { DOULA_RADIOS_MAX } from '#lib/engagementRequest.js';
import { OUTCOME_KEPT_ON_COMPLETED } from '#lib/engagementDetail.js';
import type { Rate } from '#lib/rates.js';
import { CONTRACTOR_WITHOUT_ACCEPTED_OFFER, type VisitAssignee } from '#lib/staff.js';
import type { EngagementDetail } from '#lib/bff.generated.js';
import { PREVIOUS_CONTRACT_PDF_NOTICE } from '#lib/components/molecules/ContractStatus.types.js';
import { goto } from '$app/navigation';
import { noteWrite } from '#lib/heldReads.svelte.js';
import { pageState } from '#testing/routePage.js';
import { defined } from '#testing/defined.js';
import { followTheRecordAddress, openSection as openRecordSection } from '#testing/recordAddress.svelte.js';
import { inReaderZone } from '#lib/testZone.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The `page` this route reads comes from its own fixture (#596), so the
 * params this spec installs and the params the continuum sweep installs
 * are one description. `vi.mock` is hoisted above every import, so the
 * object is declared empty here and filled from the fixture once the
 * imports have run.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('$app/navigation', () => ({ goto: vi.fn(), afterNavigate: vi.fn() }));

followTheRecordAddress(goto);

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

// A real service-worker push subscription would fail in headless Chromium
// -- the summary this spec covers doesn't depend on it, so it's stood in
// with a no-op unsubscribe.
vi.mock('#lib/pushRefresh.js', () => ({ subscribeToThreadPushMessages: vi.fn(() => vi.fn()) }));

type Detail = EngagementDetail;
// The Engagement is handed in as `data` rather than stubbed out of a
// fetch: it comes from +page.ts's load now (#695), and that load has its
// own spec. What remains mocked is the seven sections that still fill in
// after mount, every one answered with a refusal by default -- each
// section's own loader already treats that as "nothing to show" rather
// than throwing. `activityResponse` lets #486's own tests below answer
// just that one path differently, without a blanket mock stopping being
// useful to every other test in this file.
// `session` merges in from practices/[practiceId]/+layout.ts (#835) -- the
// generated `data` prop type requires it either way, since SvelteKit
// really does merge ancestor layout data into it at runtime. `roles: []`
// is fine for every test using `setup()` below: only the Contract PDF
// download (#302, its own describe block further down) reads
// `session.roles` at all, and it calls this with its own roles.
// `staffId` defaults to the roster's own first entry (#909), who holds
// `['owner', 'doula']` in the fixture -- the Doula-Owner this ticket is
// about, and the reader the picker opens on. A test about somebody the
// roster does not contain passes an id of its own.
// #885: a departure from the fixture's own session rather than a second
// description of one -- the Practice it names and the Practice the
// `respond` paths match on cannot drift apart if only one of them says it.
function sessionFor(roles: string[] = [], staffId = 'staff-1', isContractor = false) {
	return { ...session, staffId, roles, isContractor };
}

async function setup(detail: Detail, activityResponse?: Response, outcome?: string) {
	await testPage.viewport(3200, 900);
	if (activityResponse) {
		apiFetchWithSession.mockImplementation((path: string) =>
			Promise.resolve(path.includes('/activity') ? activityResponse : jsonResponse('not available', 403))
		);
	} else {
		apiFetchWithSession.mockResolvedValue(jsonResponse('not available', 403));
	}
	// No `params` prop: the screen reads `page.params`, which the
	// $app/state mock above supplies from the fixture, so the two cannot
	// disagree about which Engagement this is (#596).
	await render(Page, {
		data: { ...detail, session: sessionFor() },
		outcome
	});
}

/*
 * The record shows one section at a time: a test that asserts something in a
 * section other than the phase's first opens it by its line first (#3022),
 * which also moves focus to its heading.
 */
async function openSection(name: string) {
	await openRecordSection(name);
}

// #2199: what the page and the BFF both say to completing an Engagement
// with no birth outcome.
const OUTCOME_FIRST = 'Record what happened to the pregnancy first. If the Practice never learned, that is an answer too.';

// Renders directly rather than through setup(): that helper's own
// activityResponse-less branch always overwrites apiFetchWithSession
// with a blanket 403 (its "everything refuses by default" default),
// which would erase the fixture responder a caller sets up itself -- the
// #841 test below takes the same direct-render path for the same reason.
async function renderWithFixtureResponder(
	respondOverride?: (path: string, init?: RequestInit) => Promise<Response> | undefined,
	detail: Detail = fixtureDetail
) {
	await testPage.viewport(3200, 900);
	const respond = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		const overridden = respondOverride?.(path, init);
		if (overridden) return overridden;
		return respond(path);
	});
	await render(Page, {
		data: { ...detail, session: sessionFor(['owner', 'doula']) }
	});
}

// #268: the fixture responder, with the roster read answered separately
// -- a 200 is the Owner or Admin who may be offered a colleague to pick,
// a 403 is the plain Doula the endpoint refuses. At the outer scope
// because eslint's unicorn/consistent-function-scoping asks for it there.
//
// The read the pickers are drawn from is the Engagement-scoped one now
// (#911), not the Practice-wide roster, so that is the path a refusal or
// an outage is injected on.
async function setupWithRoster(
	rosterResponse?: Response,
	roles: string[] = ['owner', 'doula'],
	staffId = 'staff-1'
) {
	await testPage.viewport(3200, 900);
	const respond = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (rosterResponse && path.endsWith('/visit-assignees')) return Promise.resolve(rosterResponse);
		// The create and reassign writes answer with who was emailed.
		if (init?.method === 'POST' && path.endsWith('/visits')) {
			return Promise.resolve(jsonResponse({ visitId: 'visit-new', staffId: 'staff-2', notifiedStaffIds: [] }, 201));
		}
		if (init?.method === 'PATCH' && path.includes('/visits/')) {
			return Promise.resolve(jsonResponse({ visitId: 'visit-1', staffId: 'staff-2', notifiedStaffIds: [] }));
		}
		return respond(path);
	});
	await render(Page, {
		data: { ...fixtureDetail, session: sessionFor(roles, staffId) }
	});
}

// Shared by the #255, #258 and #1119 blocks below: each needs the
// Contract section actually enabled, which `setup()`'s own "everything
// refuses" default cannot give it, and each installs that differently
// (`prepareApi`, called after the viewport and before the render) --
// `mockContract`/`respondFromFixture`, defined further down this file,
// are what most callers reach for there.
async function setupWithContract(
	prepareApi: () => void,
	detail: Detail = fixtureDetail,
	contractSession: typeof session = sessionFor()
) {
	await testPage.viewport(3200, 900);
	prepareApi();
	await render(Page, {
		data: { ...detail, session: contractSession }
	});
}

// The Visits log: every Visit's own control, told apart from the sections' by the region.
function visitsLog() {
	return testPage.getByRole('region', { name: 'Visits', exact: true });
}

// A Visit's first act: "Change", or "Write notes" where it has none (#3030).
const changeButtons = () => visitsLog().getByRole('button', { name: /^(Change the Visit|Write notes)/ });

/*
 * #1999: a Visit's one action, swapping its note for its change form.
 * `row` is the Visit's place in the log: those coming up (the fixture's
 * scheduled Visit, Anne-Marie Ochieng-Whitfield, then its unscheduled one,
 * Jordan Reyes), then the earlier ones.
 */
async function changeVisit(row: number) {
	await changeButtons().nth(row).click();
}

// #2231: a Visit's Reassign, an Owner's or an Admin's.
async function reassignVisit(row: number) {
	await visitsLog().getByRole('button', { name: /^Reassign/ }).nth(row).click();
}

const reassignPicker = () => testPage.getByLabelText('Who takes this Visit instead?');

// A Visit as the BFF sends it, for the order case below (#1999).
function visitRow(visitId: string, staffName: string, createdAt: string, scheduledAt?: string) {
	return { visitId, staffId: 'staff-1', staffName, createdAt, ...(scheduledAt && { scheduledAt }), type: 'prenatal' };
}

// #1999: the add step opens only when asked, from its one opener.
async function openAddVisit() {
	await testPage.getByRole('button', { name: 'Add a Visit' }).click();
}

// #3655: the add step is the Schedule's own drawer, with the care already known.
const visitPicker = () => testPage.getByRole('dialog', { name: 'Add a Visit' }).getByLabelText('Doula');

// #3655: Move, or Schedule for a Visit with no day, in the Schedule's own drawer.
async function openMoveVisit(row: number) {
	await visitsLog().getByRole('button', { name: /^(Move|Schedule) the Visit/ }).nth(row).click();
}

async function moveVisitTo(row: number, day: string, time: string) {
	await openMoveVisit(row);
	await testPage.getByLabelText('Day', { exact: true }).fill(day);
	await testPage.getByLabelText('Time', { exact: true }).fill(time);
	await testPage.getByRole('button', { name: /^(Move|Schedule) the Visit$/ }).click();
}

/*
 * #3665: the acts sit in the panels, each beside what it changes: the due
 * date's in the header, the care phase's in Care, the Doulas' in Doulas. A
 * button a container query hides is not the one to press.
 */
const HEADER_ACTS: Record<string, { panel: string; act: RegExp }> = {
	'due date': { panel: '.under-title', act: /^(Change due date|Add due date)$/ },
	'care phase': { panel: 'Care', act: /^(End care|Start care|Reopen care)$/ },
	Doula: { panel: 'Doulas', act: /^(Change|Add a Doula)$/ }
};

const nameOf = (button: HTMLButtonElement) => button.getAttribute('aria-label') ?? button.textContent.trim();

function changeButton(changes: string): HTMLButtonElement | undefined {
	// The care kind is a toggle in Kind of care: the half that is not pressed is the change.
	if (changes === 'care') {
		return document.querySelector<HTMLButtonElement>('#kind-of-care input[type="radio"]:not(:checked)') ?? undefined;
	}
	const { panel, act } = defined(HEADER_ACTS[changes]);
	const roots =
		changes === 'due date'
			? [...document.querySelectorAll(panel)]
			: [...document.querySelectorAll('.record-panels details')].filter(
					(node) => node.querySelector('h2')?.textContent.trim() === panel
				);
	return roots
		.flatMap((node) => [...node.querySelectorAll('button')])
		.find((button) => !button.closest('[aria-hidden="true"]') && act.test(nameOf(button)));
}

// The Kind of care region.
function summaryCard() {
	return testPage.elementLocator(document.querySelector<HTMLElement>('#kind-of-care')!);
}

// One half of the Care toggle in Kind of care (#3039).
const careHalf = (name: string) => summaryCard().getByRole('group', { name: 'Kind of care' }).getByRole('radio', { name });

// The header and the panels: care phase, due day and the Doulas (#2755). Not
// the Kind of care region.
function statusLine() {
	const where = testPage;
	return {
		getByText: (...arguments_: Parameters<typeof where.getByText>) => where.getByText(...arguments_).last(),
		getByRole: (...arguments_: Parameters<typeof where.getByRole>) => where.getByRole(...arguments_).last()
	};
}

// A section that is not one of the page's three opens from its address.
function atVisits() {
	pageState.url = new URL('#visits', pageState.url);
}

const beforeTheBirthDetail: Detail = { ...fixtureDetail, birthOutcome: undefined, pregnancyEndedOn: undefined };

async function backToPanels() {
	document.querySelector<HTMLAnchorElement>('.split-back a')?.click();
	await expect.poll(() => document.querySelector('.record-panels details')).not.toBeNull();
}

async function openChange(changes: string) {
	if (changes !== 'due date' && changes !== 'care' && !document.querySelector('.record-panels details')) {
		document.querySelector<HTMLAnchorElement>('.split-back a')?.click();
	}
	await vi.waitFor(() => expect(changeButton(changes)).toBeDefined());
	const button = changeButton(changes)!;
	const folded = button.closest('details');
	if (folded) folded.open = true;
	await testPage.elementLocator(button).click();
}

// #2118: a birth Engagement with no due date and no birth outcome yet --
// one approved without a date, or moved from postpartum to birth.
const noDueDateDetail: Detail = {
	...fixtureDetail,
	dueDate: undefined,
	birthOutcome: undefined,
	pregnancyEndedOn: undefined
};

describe('Staff Engagement detail summary', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	// #2004: her full name, the title her own Client record carries, not
	// the first name the page's sentences use.
	it("titles the page with the Client's full name", async () => {
		await setup(fixtureDetail);

		await expect
			.element(testPage.getByRole('heading', { level: 1, name: fixtureDetail.clientDisplayName }))
			.toBeVisible();
	});

	// #3039: Details holds the Client's contact card, the care kind and the note;
	// the three acts are on the header.
	it('holds the care kind, and no summary list', async () => {
		await testPage.viewport(3200, 900);
		apiFetchWithSession.mockResolvedValue(jsonResponse('not available', 403));
		await render(Page, { data: { ...fixtureDetail, session: sessionFor(['owner', 'doula']) } });
		await openSection('Kind of care');

		await expect.element(summaryCard().getByText(/^Started [A-Z]/)).toBeVisible();
		await expect.element(summaryCard().getByRole('group', { name: 'Kind of care' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Handoff', exact: true }))
			.toHaveAttribute('href', expect.stringMatching(/\/engagements\/[^/]+\/handoff$/));
		await expect.element(testPage.getByRole('link', { name: 'Client record', exact: true })).toBeVisible();
		expect(document.querySelector('#kind-of-care dl')).toBeNull();
	});

	it('gives an Owner who is a Doula an act beside each fact she may change, Due among them (#2013)', async () => {
		await testPage.viewport(3200, 900);
		apiFetchWithSession.mockResolvedValue(jsonResponse('not available', 403));
		await render(Page, { data: { ...beforeTheBirthDetail, session: sessionFor(['owner', 'doula']) } });

		await vi.waitFor(() => expect(changeButton('care phase')).toBeDefined());
		expect(changeButton('due date')).toBeDefined();
	});

	// A contractor Doula may change none of these facts, and the BFF
	// answers her with no status moves and no canAttachSelf, so her header
	// has no act at all: an action she may not take is not shown.
	it('gives a contractor Doula no act on the header and no toggle in Kind of care', async () => {
		await testPage.viewport(3200, 900);
		apiFetchWithSession.mockResolvedValue(jsonResponse('not available', 403));
		await render(Page, {
			data: {
				...fixtureDetail,
				statusMoves: [],
				canAttachSelf: false,
				session: { ...sessionFor(['doula']), isContractor: true }
			}
		});
		await openSection('Kind of care');

		await expect.element(summaryCard().getByText(/^Started [A-Z]/)).toBeVisible();
		expect(statusLine().getByRole('button').elements()).toHaveLength(0);
		expect(summaryCard().getByRole('group', { name: 'Kind of care' }).elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('link', { name: 'Message the Client' })).toBeVisible();
	});

	it('draws the header actions above the summary and no back link above the name (#3022)', async () => {
		await setup(fixtureDetail);

		await expect
			.element(testPage.getByRole('link', { name: 'Message the Client' }))
			.toHaveAttribute('href', '#messages');
		expect(testPage.getByRole('link', { name: 'Clients', exact: true }).elements()).toHaveLength(0);
	});

	it.each([
		[375, 740],
		[1280, 800]
	])("gives a link to the Client's own record in the card at %ix%i", async (width, height) => {
		await setup(fixtureDetail);
		await testPage.viewport(width, height);

		const line = testPage.getByRole('link', { name: 'Client record', exact: true });
		await expect.element(line).toBeVisible();
		await expect.element(line).toHaveAttribute('href', `/practices/practice-1/clients/${fixtureDetail.clientId}`);
	});

	// The rubric's 8b: the line under the name still leaves the Birth Plan
	// line on a phone's first screen, below the shell's top bar (60px, not
	// mounted here).
	it('still holds every folded panel on the first screen at 375x740', async () => {
		await setup(beforeTheBirthDetail);
		await testPage.viewport(375, 740);

		const panels = [...document.querySelectorAll('.record-panels summary')];
		expect(panels.length).toBeGreaterThan(1);
		expect(panels.at(-1)!.getBoundingClientRect().bottom + 60).toBeLessThanOrEqual(740);
	});

	it('gives a contractor Doula the same link to the Client record', async () => {
		await testPage.viewport(375, 740);
		apiFetchWithSession.mockResolvedValue(jsonResponse('not available', 403));
		await render(Page, {
			data: { ...fixtureDetail, statusMoves: [], canAttachSelf: false, session: { ...sessionFor(['doula']), isContractor: true } }
		});

		await expect
			.element(testPage.getByRole('link', { name: 'Client record', exact: true }))
			.toBeVisible();
	});

	it('names the link without a name once the Client is erased', async () => {
		await setup({ ...fixtureDetail, clientStanding: 'erased' as const, clientHasEmail: false });

		await expect
			.element(testPage.getByRole('link', { name: 'Client record', exact: true }))
			.toHaveAttribute('href', `/practices/practice-1/clients/${fixtureDetail.clientId}`);
	});

	it('shows the due date under its own label in the header, and Created in Details (#538)', async () => {
		// The fixture's own Engagement (#596) already carries a due date.
		await setup(beforeTheBirthDetail);
		await openSection('Kind of care');

		await expect.element(testPage.getByText(/^\d+ weeks, due Mar 1/)).toBeVisible();
		await expect.element(summaryCard().getByText(/^Started [A-Z]/)).toBeVisible();
	});

	// ADR-0017: a postpartum-only Engagement has no due date. #538 asks for
	// nothing to show, not a blank row and not a placeholder -- the row is
	// left out of the DescriptionList's own items entirely. The fixture's
	// Engagement always carries a due date, so a Detail with none is this
	// test's own -- the fixture has no way to hold the absence (#596).
	it('shows nothing for a postpartum Engagement with no due date -- no blank label, no placeholder', async () => {
		await setup({ ...fixtureDetail, kind: 'postpartum', dueDate: undefined });

		await expect.element(statusLine().getByText('Active', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Due', { exact: true })).not.toBeInTheDocument();
	});

	// #2118: once a birth outcome is recorded the card does not ask for a
	// first due date. After a loss, or when the Practice never learned what
	// happened, ADR-0015 standing rule 1 forbids presuming an expected
	// baby; after a live birth the pregnancy has ended, the On-call window
	// ends on the date it ended, and a first date would drive nothing (the
	// reason canChangeKind stops offering postpartum to birth).
	it.each(['live_birth', 'loss', 'unknown'])('shows no Due row on a birth Engagement with no due date after %s', async (outcome) => {
		await setup({ ...fixtureDetail, dueDate: undefined, birthOutcome: outcome });

		await expect.element(statusLine().getByText('Active', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Due', { exact: true })).not.toBeInTheDocument();
		expect(testPage.getByRole('button', { name: /^Add due date/ }).elements()).toHaveLength(0);
	});

	// A contractor Doula has no due line to read and no link to give one.
	it('gives a contractor Doula no due line and no way to give one', async () => {
		await testPage.viewport(3200, 900);
		apiFetchWithSession.mockResolvedValue(jsonResponse('not available', 403));
		await render(Page, {
			data: {
				...noDueDateDetail,
				statusMoves: [],
				canAttachSelf: false,
				session: { ...sessionFor(['doula']), isContractor: true }
			}
		});

		await expect.element(statusLine().getByText('Active', { exact: true })).toBeVisible();
		expect(testPage.getByText('Not given', { exact: true }).elements()).toHaveLength(0);
		expect(testPage.getByRole('button', { name: /^(Change|Give)/ }).elements()).toHaveLength(0);
	});
});

describe('a birth Engagement with no due date (#2118)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('offers only Add due date where the header has no due line', async () => {
		await setupDueDate(['owner'], undefined, noDueDateDetail);

		await expect.element(statusLine().getByRole('button', { name: 'Add due date' })).toBeVisible();
		expect(testPage.getByText('No due date').elements()).toHaveLength(0);
	});

	it('opens the due date form from the On call pane that waits for it', async () => {
		await testPage.viewport(3200, 900);
		const respond = toApiResponder(fixture);
		apiFetchWithSession.mockImplementation((path: string) =>
			path.endsWith('/on-call')
				? Promise.resolve(jsonResponse({ ...onCallPanel, window: undefined, doulas: [], gaps: [], noWindowReason: 'no_due_date' }))
				: respond(path)
		);
		await render(Page, { data: { ...noDueDateDetail, session: sessionFor(['owner']) } });
		await openSection('On call');

		await testPage.getByRole('region', { name: 'On call' }).getByRole('button', { name: 'Add due date' }).click();

		await expect.element(dueDateGroup()).toBeVisible();
	});

	it('opens the date form with three empty boxes', async () => {
		await setupDueDate(['doula'], undefined, noDueDateDetail);
		await openChange('due date');

		await expect.element(dueDateGroup().getByLabelText('Month')).toHaveValue('');
		await expect.element(dueDateGroup().getByLabelText('Day')).toHaveValue('');
		await expect.element(dueDateGroup().getByLabelText('Year')).toHaveValue('');
	});

	it('saves a first date and shows it on the card', async () => {
		await setupDueDate(['owner'], undefined, noDueDateDetail);
		await openChange('due date');
		await dueDateGroup().getByLabelText('Month').fill('3');
		await dueDateGroup().getByLabelText('Day').fill('15');
		await dueDateGroup().getByLabelText('Year').fill('2027');

		await testPage.getByRole('button', { name: 'Save due date' }).click();

		await expect.element(testPage.getByText('The due date is now Mar 15, 2027.')).toBeVisible();
		await expect.element(statusLine().getByText(/due Mar 15/)).toBeVisible();
		await expect.element(statusLine().getByRole('button', { name: 'Change' }).first()).toBeVisible();
		expect(callsTo('/due-date').at(-1)?.[1]).toEqual({
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ dueDate: '2027-03-15' })
		});
	});
});

// #2013: the page as a reader with roles sees it, every read answered by
// the fixture and the due-date write answered by `dueResponse`.
async function setupDueDate(
	roles: string[],
	dueResponse: Response = jsonResponse({ engagementId: 'x', dueDate: '2027-03-15' }),
	detail: Detail = beforeTheBirthDetail
) {
	await testPage.viewport(3200, 900);
	const respond = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string) =>
		path.endsWith('/due-date') ? Promise.resolve(dueResponse) : respond(path)
	);
	await render(Page, { data: { ...detail, session: sessionFor(roles) } });
}

function dueDateGroup() {
	return testPage.getByRole('group', { name: 'New due date' });
}

function callsTo(suffix: string) {
	return apiFetchWithSession.mock.calls.filter(([path]) => String(path).endsWith(suffix));
}

describe("the due date's Change (#2013)", () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('gives an employee Doula the Change too, the same role table as the other facts', async () => {
		await setupDueDate(['doula']);

		await vi.waitFor(() => expect(changeButton('due date')).toBeDefined());
	});

	it('opens the date in three boxes holding the date there now', async () => {
		await setupDueDate(['owner']);
		await openChange('due date');

		await expect.element(dueDateGroup()).toBeVisible();
		await expect.element(dueDateGroup().getByLabelText('Month')).toHaveValue('03');
		await expect.element(dueDateGroup().getByLabelText('Day')).toHaveValue('01');
		await expect.element(dueDateGroup().getByLabelText('Year')).toHaveValue('2027');
		await expect.element(testPage.getByRole('button', { name: 'Save due date' })).toBeVisible();
	});

	it('saves the new date, closes the form and shows the new date on the card', async () => {
		await setupDueDate(['owner']);
		await openChange('due date');
		await dueDateGroup().getByLabelText('Day').fill('15');
		const onCallReads = callsTo('/on-call').length;
		const activityReadCount = apiFetchWithSession.mock.calls.filter(([path]) => String(path).includes('/activity')).length;

		await testPage.getByRole('button', { name: 'Save due date' }).click();

		await expect.element(testPage.getByText('The due date is now Mar 15, 2027.')).toBeVisible();
		await expect.element(statusLine().getByText(/due Mar 15/)).toBeVisible();
		await expect.element(dueDateGroup()).not.toBeInTheDocument();
		expect(callsTo('/due-date').at(-1)?.[1]).toEqual({
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ dueDate: '2027-03-15' })
		});
		// The On-call window and the ledger both follow the new date.
		await vi.waitFor(() => expect(callsTo('/on-call').length).toBeGreaterThan(onCallReads));
		await vi.waitFor(() =>
			expect(apiFetchWithSession.mock.calls.filter(([path]) => String(path).includes('/activity')).length).toBeGreaterThan(
				activityReadCount
			)
		);
	});

	it('refuses a date with a box left empty before anything is sent', async () => {
		await setupDueDate(['owner']);
		await openChange('due date');
		await dueDateGroup().getByLabelText('Year').fill('');

		await testPage.getByRole('button', { name: 'Save due date' }).click();

		await expect.element(testPage.getByRole('link', { name: 'The due date must include a year' })).toBeVisible();
		expect(callsTo('/due-date')).toHaveLength(0);
	});

	it('asks for a date when all three boxes are emptied', async () => {
		await setupDueDate(['owner']);
		await openChange('due date');
		await dueDateGroup().getByLabelText('Month').fill('');
		await dueDateGroup().getByLabelText('Day').fill('');
		await dueDateGroup().getByLabelText('Year').fill('');

		await testPage.getByRole('button', { name: 'Save due date' }).click();

		await expect.element(testPage.getByRole('link', { name: 'Enter the due date' })).toBeVisible();
		expect(callsTo('/due-date')).toHaveLength(0);
	});

	it("puts the BFF's own refusal on the boxes and leaves the form open", async () => {
		const refusal = jsonResponse(
			{
				code: 'INVALID_ARGUMENT',
				message: 'The due date must be a calendar day, YYYY-MM-DD',
				details: { dueDate: 'Enter the due date as a real date, like 2027-04-23' }
			},
			400
		);
		await setupDueDate(['owner'], refusal);
		await openChange('due date');

		await testPage.getByRole('button', { name: 'Save due date' }).click();

		await expect
			.element(testPage.getByRole('link', { name: 'Enter the due date as a real date, like 2027-04-23' }))
			.toBeVisible();
		await expect.element(dueDateGroup()).toBeVisible();
	});

	it('closes the dialog on Escape, sending nothing', async () => {
		await setupDueDate(['owner']);
		await openChange('due date');
		await expect.element(dueDateGroup()).toBeVisible();

		await userEvent.keyboard('{Escape}');

		await expect.element(dueDateGroup()).not.toBeInTheDocument();
		expect(callsTo('/due-date')).toHaveLength(0);
	});

	it('closes the form on Cancel, leaving the date as it was', async () => {
		await setupDueDate(['owner']);
		await openChange('due date');

		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(dueDateGroup()).not.toBeInTheDocument();
		await expect.element(testPage.getByText(/weeks, due Mar 1/)).toBeVisible();
		// Cancel hands focus back to the link that opened the form.
		await expect.element(testPage.getByRole('button', { name: 'Change due date' })).toHaveFocus();
	});
});

// #1611, #1710: a save that leads here says what it did, such as an
// approved start at the end of a new Client's flow. +page.svelte takes
// the message while the save's navigation runs and hands it over
// (`streamed-pages.svelte.spec.ts`).
describe('the status message after a save that leads here (#1611, #1710)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('says what the save did, as a status, and takes focus', async () => {
		await setup(fixtureDetail, undefined, `Work with ${fixtureDetail.clientName} started.`);

		const message = testPage.getByRole('status').filter({ hasText: `Work with ${fixtureDetail.clientName} started.` });
		await expect.element(message).toBeVisible();
		await expect.element(message).toHaveFocus();
	});

	it('says nothing on a visit no save sent, such as a reload', async () => {
		await setup(fixtureDetail);

		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		await expect.element(testPage.getByText(/started\.$/)).not.toBeInTheDocument();
	});
});

// #253: the status-move controls -- exactly what Detail.statusMoves
// names, nothing hand-decided in the component.
describe('the status-move controls (#253)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('shows no status control at all when statusMoves is empty', async () => {
		await setup({ ...fixtureDetail, statusMoves: [] });
		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'End care' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('button', { name: /reopen|mark care as active/i })).not.toBeInTheDocument();
		// #1998: and the Care phase row has no Change to open.
		expect(changeButton('care phase')).toBeUndefined();
	});

	it('offers one act on Care phase in Intake, and ends the work from Details (#3103)', async () => {
		await renderWithFixtureResponder(() => {}, { ...fixtureDetail, status: 'intake', statusMoves: ['active', 'completed'] });

		await expect.element(statusLine().getByRole('button', { name: 'Start care' })).toBeVisible();
		expect(statusLine().getByRole('button', { name: 'End care' }).elements()).toHaveLength(0);
		await openSection('Kind of care');
		await summaryCard().getByRole('button', { name: 'End care' }).click();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'End care' })).toBeVisible();
	});

	it('moves status directly for a move that is not completing, and reflects it without a reload', async () => {
		const requests: { path: string; body: unknown }[] = [];
		await renderWithFixtureResponder(
			(path, init) => {
				if (init?.method !== 'PATCH' || !path.endsWith('/status')) return;
				requests.push({ path, body: typeof init.body === 'string' ? sentJson(init) : undefined });
				return Promise.resolve(jsonResponse({ status: 'active', statusMoves: ['completed'] }));
			},
			{ ...fixtureDetail, status: 'completed', statusMoves: ['active'] }
		);

		await openChange('care phase');

		await expect.poll(() => requests).toHaveLength(1);
		expect(defined(requests[0]).body).toEqual({ status: 'active' });
		await expect.element(statusLine().getByText('Active', { exact: true })).toBeVisible();
		// #1998: the save closes the row's form and says what changed, in
		// the focus the pressed button had.
		await expect.element(testPage.getByText('Care is now Active.')).toHaveFocus();
		await expect.element(statusLine().getByRole('button', { name: 'End care' })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Reopen care' }).elements()).toHaveLength(0);
	});

	// #2308: a completed Engagement keeps its outcome, so Remove points her
	// at the summary's care phase, where Reopen is, and sends nothing.
	it('sends an Owner removing a completed Engagement\'s outcome to the care phase first', async () => {
		const requests: string[] = [];
		await testPage.viewport(3200, 900);
		const respond = toApiResponder(fixture);
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (init?.method === 'PUT') requests.push(path);
			return respond(path);
		});
		await render(Page, {
			data: { ...fixtureDetail, status: 'completed', statusMoves: ['active'], session: sessionFor(['owner']) }
		});
		await openSection('Birth outcome');

		await testPage.getByRole('button', { name: 'Remove this record' }).click();

		await expect.element(testPage.getByText(OUTCOME_KEPT_ON_COMPLETED)).toHaveFocus();
		await testPage.getByRole('button', { name: 'Go to Reopen care' }).click();
		await expect.element(statusLine().getByRole('button', { name: 'Reopen care' })).toHaveFocus();
		await expect.element(statusLine().getByRole('button', { name: 'Reopen care' })).toBeVisible();
		expect(requests).toEqual([]);
	});

	it('asks for a reason before completing, and refuses to submit without one', async () => {
		const requests: unknown[] = [];
		await renderWithFixtureResponder((path, init) => {
			if (init?.method !== 'PATCH' || !path.endsWith('/status')) return;
			requests.push(init.body);
			return Promise.resolve(jsonResponse({ status: 'completed', statusMoves: ['active'] }));
		});

		await openChange('care phase');
		await testPage.getByRole('dialog').getByRole('button', { name: 'End care' }).click();

		// GOV.UK's own pattern says the message twice -- once in the error
		// summary's link, once against the radio group itself. Both are
		// role="alert" (the same disambiguation the sibling
		// engagement-requests/new spec uses for its own refusal).
		await expect
			.element(testPage.getByRole('link', { name: 'Select why care is ending' }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('alert').last())
			.toHaveTextContent('Select why care is ending');
		expect(requests).toHaveLength(0);
	});

	it('submits the chosen reason and note, then reflects the new status', async () => {
		const requests: { path: string; body: unknown }[] = [];
		await renderWithFixtureResponder((path, init) => {
			if (init?.method !== 'PATCH' || !path.endsWith('/status')) return;
			requests.push({ path, body: typeof init.body === 'string' ? sentJson(init) : undefined });
			return Promise.resolve(jsonResponse({ status: 'completed', statusMoves: ['active'] }));
		});

		await openChange('care phase');
		await testPage.getByLabelText('The work finished as agreed').click();
		await testPage.getByLabelText('Note (optional)').fill('Baby arrived safely.');
		const onCallReads = callsTo('/on-call').length;
		await testPage.getByRole('dialog').getByRole('button', { name: 'End care' }).click();

		await expect.poll(() => requests).toHaveLength(1);
		// #2270: completion ends every Attachment, so On call is read again.
		await vi.waitFor(() => expect(callsTo('/on-call').length).toBeGreaterThan(onCallReads));
		expect(defined(requests[0]).body).toEqual({
			status: 'completed',
			endingReason: 'care_complete',
			endingNote: 'Baby arrived safely.'
		});
		await expect.element(statusLine().getByText('Completed', { exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('dialog').getByRole('button', { name: 'End care' })).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Care is now Completed.')).toHaveFocus();
	});

	// #1998: the completion question now sits inside the summary card's
	// Care phase row, the narrowest room it has had. No sweep presses a
	// Change, so this is where that open form is measured at 320px, with
	// its error summary on screen.
	it('never scrolls the document sideways at 320px with the completion question open', async () => {
		await renderWithFixtureResponder();
		await testPage.viewport(320, 800);

		await openChange('care phase');
		await testPage.getByRole('dialog').getByRole('button', { name: 'End care' }).click();

		await expect
			.element(testPage.getByRole('link', { name: 'Select why care is ending' }))
			.toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	it('shows the refusal when the BFF rejects the move', async () => {
		await renderWithFixtureResponder((path, init) => {
			if (init?.method !== 'PATCH' || !path.endsWith('/status')) return;
			return Promise.resolve(jsonResponse('endingReason is required to complete this work', 400));
		});

		await openChange('care phase');
		await testPage.getByLabelText('The work finished as agreed').click();
		await testPage.getByRole('dialog').getByRole('button', { name: 'End care' }).click();

		await expect
			.element(testPage.getByText('endingReason is required to complete this work'))
			.toBeVisible();
	});

	// #2199: ADR-0015 will not let an Engagement reach 'completed' while
	// its birth outcome is null, so the page says so before it asks why
	// the Engagement is ending, in the order the rule needs, and links to
	// the section that answers it.
	it('asks for the birth outcome before the ending reason when none is recorded', async () => {
		const requests: unknown[] = [];
		await renderWithFixtureResponder(
			(path, init) => {
				if (init?.method !== 'PATCH' || !path.endsWith('/status')) return;
				requests.push(init.body);
				return Promise.resolve(jsonResponse({ status: 'completed', statusMoves: ['active'] }));
			},
			{ ...fixtureDetail, birthOutcome: undefined, pregnancyEndedOn: undefined }
		);

		await openChange('care phase');

		await expect.element(testPage.getByText(OUTCOME_FIRST)).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Record what happened' }))
			.toHaveAttribute('href', '#birth-outcome');
		expect(testPage.getByRole('radiogroup', { name: 'Why is care ending?' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('dialog').getByRole('button', { name: 'End care' }).elements()).toHaveLength(0);
		expect(requests).toHaveLength(0);

		// Following the link takes the reader to the Birth outcome section and closes the dialog.
		await testPage.getByRole('link', { name: 'Record what happened' }).click();
		await expect.element(testPage.getByText(OUTCOME_FIRST)).not.toBeInTheDocument();
	});

	it('closes the completion question on Cancel, completing nothing', async () => {
		const requests: unknown[] = [];
		await renderWithFixtureResponder((path, init) => {
			if (init?.method === 'PATCH' && path.endsWith('/status')) requests.push(init.body);
			return;
		});
		await openChange('care phase');
		await expect.element(testPage.getByRole('dialog').getByRole('button', { name: 'End care' })).toBeVisible();

		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByRole('dialog').getByRole('button', { name: 'End care' })).not.toBeInTheDocument();
		expect(requests).toHaveLength(0);
	});

	// #940: the BFF still refuses with a named 409 where the page's own
	// reading was stale (an outcome removed in another tab), and its words
	// are written for this screen (#2199).
	it('shows the BFF refusal when the Engagement has no birth outcome recorded', async () => {
		await renderWithFixtureResponder((path, init) => {
			if (init?.method !== 'PATCH' || !path.endsWith('/status')) return;
			return Promise.resolve(jsonResponse({ code: 'BIRTH_OUTCOME_REQUIRED', message: OUTCOME_FIRST }, 409));
		});

		await openChange('care phase');
		await testPage.getByLabelText('The work finished as agreed').click();
		await testPage.getByRole('dialog').getByRole('button', { name: 'End care' }).click();

		await expect.element(testPage.getByText(OUTCOME_FIRST)).toBeVisible();
		// The completion form stays open behind the refusal: the reader's
		// reason and note survive while she goes and records the outcome,
		// rather than being thrown away by a page that reset itself.
		await expect.element(testPage.getByRole('dialog').getByRole('button', { name: 'End care' })).toBeVisible();
	});
});

// #2105: `count` ledger entries told apart by their actor, "Doula 1" up.
function ledgerEntries(count: number, firstActor = 1) {
	return Array.from({ length: count }, (_, index) => ({
		id: `activity-${firstActor + index}`,
		action: 'visit_logged',
		actorKind: 'staff',
		actorName: `Doula ${firstActor + index}`,
		createdAt: new Date().toISOString()
	}));
}

// #486 AC4, #3624: the piece of care's own activity, read from the
// Practice's activity narrowed to it (?engagement=), drawn as Moments.
describe('the Activity ledger section (#486, #3624)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('renders the ledger under an Activity heading, low on the page', async () => {
		await setup(
			fixtureDetail,
			jsonResponse({
				items: [
					{
						subjectKind: 'engagement',
						subjectId: fixtureDetail.engagementId,
						action: 'visit_logged',
						actorKind: 'staff',
						actorName: 'Maya Torres',
						createdAt: new Date().toISOString()
					}
				],
				hasMore: false
			})
		);
		await openSection('Activity');

		await expect.element(testPage.getByRole('heading', { name: 'Activity' })).toBeVisible();
		await expect.element(testPage.getByText('Visit added', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText(/^Maya Torres, today/)).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/activity?engagement=engagement-1');
	});

	it('names the signed-in Staff member You on her own entries and leaves everyone else named (#3270)', async () => {
		const entry = (actorName: string, actorStaffId: string) => ({
			id: actorStaffId,
			subjectKind: 'engagement',
			subjectId: fixtureDetail.engagementId,
			action: 'visit_logged',
			actorKind: 'staff',
			actorName,
			actorStaffId,
			createdAt: new Date().toISOString()
		});
		await setup(
			fixtureDetail,
			jsonResponse({ items: [entry('Maya Torres', 'staff-1'), entry('Dee Whitlock', 'staff-2')], hasMore: false })
		);
		await openSection('Activity');

		const activity = testPage.getByRole('region', { name: 'Activity', exact: true });
		await expect.element(activity.getByText(/^You, today/)).toBeVisible();
		await expect.element(activity.getByText(/^Dee Whitlock, today/)).toBeVisible();
		await expect.element(activity.getByText(/Maya Torres/)).not.toBeInTheDocument();
	});

	it('draws each entry as a list item, with who and when as one time under it, and no table', async () => {
		await setup(fixtureDetail, jsonResponse({ items: ledgerEntries(2), hasMore: false }));
		await openSection('Activity');
		const activity = testPage.getByRole('region', { name: 'Activity', exact: true });

		await expect.element(activity.getByText(/^Doula 1, today/)).toBeVisible();
		expect(activity.getByRole('table').elements()).toHaveLength(0);
		expect(activity.getByRole('listitem').elements().length).toBeGreaterThanOrEqual(2);
		expect(activity.getByText(/^Doula 1, today/).element().closest('time')?.getAttribute('datetime')).toBeTruthy();
	});

	it('folds a run of small edits behind how many there are, and opens nothing for the care it is on', async () => {
		const at = new Date().toISOString();
		const small = (id: string) => ({ id, action: 'visit_notes_edited', small: true, actorKind: 'staff', actorName: 'Maya Torres', createdAt: at });
		await setup(
			fixtureDetail,
			jsonResponse({
				items: [
					{ ...ledgerEntries(1)[0], opens: { kind: 'visit', engagementId: 'engagement-1', visitId: 'visit-1' } },
					small('small-1'),
					small('small-2'),
					{ id: 'care', action: 'care_phase_changed', actorKind: 'staff', actorName: 'Maya Torres', createdAt: at, opens: { kind: 'engagement', engagementId: 'engagement-1' } }
				],
				hasMore: false
			})
		);
		await openSection('Activity');
		const activity = testPage.getByRole('region', { name: 'Activity', exact: true });

		await expect
			.element(activity.getByRole('link', { name: 'Visit added' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1#visit-visit-1');
		await expect.element(activity.getByText('Care phase changed')).toBeVisible();
		await expect.element(activity.getByRole('link', { name: 'Care phase changed' })).not.toBeInTheDocument();
		await expect.element(activity.getByText('Visit notes changed').first()).not.toBeVisible();
		await activity.getByText('2 small changes').click();
		await expect.element(activity.getByText('Visit notes changed').first()).toBeVisible();
	});

	it('names the Visit that started care, and opens it (#3756)', async () => {
		const phases = { statusBefore: 'intake', statusAfter: 'active' };
		const move = { action: 'care_phase_changed', actorKind: 'staff', actorName: 'Maya Torres', createdAt: new Date().toISOString() };
		await setup(
			fixtureDetail,
			jsonResponse({
				items: [
					{
						...move,
						id: 'caused',
						opens: { kind: 'visit', engagementId: 'engagement-1', visitId: 'visit-1' },
						facts: { kind: 'change', values: { ...phases, causedBy: 'visit_logged', visitScheduledAt: '2031-03-07T17:00:00Z' } }
					},
					{ ...move, id: 'before', facts: { kind: 'change', values: phases } }
				],
				hasMore: false
			})
		);
		await openSection('Activity');

		const activity = testPage.getByRole('region', { name: 'Activity', exact: true });
		const caused = activity.getByRole('listitem').filter({ hasText: 'Care started' });
		await expect.element(caused.getByText('Visit added Mar 7, 2031')).toBeVisible();
		await expect.element(caused.getByText(/^Maya Torres, today/)).toBeVisible();
		await expect
			.element(caused.getByRole('link', { name: 'Care started' }))
			.toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1#visit-visit-1');
		const before = activity.getByRole('listitem').filter({ hasText: 'Care phase changed' });
		await expect.element(before.getByText(/^From\s*Intake\s*to\s*Active$/)).toBeVisible();
	});

	it('shows who changed a fact, from what, to what (#1423)', async () => {
		await setup(
			fixtureDetail,
			jsonResponse({
				items: [
					{
						action: 'kind_changed',
						facts: { kind: 'change', values: { kindBefore: 'birth', kindAfter: 'postpartum' } },
						actorKind: 'staff',
						actorName: 'Maya Torres',
						createdAt: new Date().toISOString()
					}
				],
				hasMore: false
			})
		);
		await openSection('Activity');

		const activity = testPage.getByRole('region', { name: 'Activity', exact: true });
		await expect.element(activity.getByText('Type of care changed', { exact: true })).toBeVisible();
		await expect.element(activity.getByText(/^From\s*Birth\s*to\s*Postpartum$/)).toBeVisible();
		await expect.element(activity.getByText(/^Maya Torres, today/)).toBeVisible();
	});

	it('shows the empty-ledger message when the Engagement has no activity yet', async () => {
		await setup(fixtureDetail, jsonResponse({ items: [], hasMore: false }));
		await openSection('Activity');

		await expect.element(testPage.getByText('Nothing has happened yet.')).toBeVisible();
	});

	it('says so when the ledger cannot be read', async () => {
		await setup(fixtureDetail, jsonResponse('nope', 403));
		await openSection('Activity');

		await expect.element(testPage.getByText('We could not load the Activity.')).toBeVisible();
	});

	// #2105: the newest eight, as the Overview's Recent activity shows, and
	// "Load more" for the rest in place.
	it('shows the newest five entries, and the rest after "Load more"', async () => {
		await setup(fixtureDetail, jsonResponse({ items: ledgerEntries(9), hasMore: false }));
		await openSection('Activity');

		await expect.element(testPage.getByText(/^Doula 5, today/)).toBeVisible();
		await expect.element(testPage.getByText(/^Doula 6, today/)).not.toBeInTheDocument();

		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByText(/^Doula 9, today/)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
	});

	it('reads the next page once every entry already read is shown', async () => {
		apiFetchWithSession.mockImplementation((path: string) => {
			if (path.includes('/activity?engagement=engagement-1&cursor=next')) {
				return Promise.resolve(jsonResponse({ items: ledgerEntries(1, 10), hasMore: false }));
			}
			if (path.includes('/activity')) {
				return Promise.resolve(jsonResponse({ items: ledgerEntries(9), hasMore: true, nextCursor: 'next' }));
			}
			return Promise.resolve(jsonResponse('not available', 403));
		});
		await testPage.viewport(3200, 900);
		await render(Page, { data: { ...fixtureDetail, session: sessionFor() } });
		await openSection('Activity');

		await testPage.getByRole('button', { name: 'Load more' }).click();
		await expect.element(testPage.getByText(/^Doula 9, today/)).toBeVisible();

		await testPage.getByRole('button', { name: 'Load more' }).click();
		await expect.element(testPage.getByText(/^Doula 10, today/)).toBeVisible();
	});
});

const arrivalVisit = (visitId: string) => ({
	visitId,
	staffId: 'staff-1',
	staffName: 'Lena Vasquez',
	createdAt: '2026-09-01T15:00:00Z',
	scheduledAt: '2026-09-02T15:00:00Z',
	type: 'prenatal',
	isOffEngagement: false
});

// #250: a Visit's own scheduled date, distinct from createdAt.
describe('the Visits section When column and schedule control (#250)', () => {
	beforeEach(atVisits);
	inReaderZone('Asia/Tokyo');
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('shows a formatted date for a scheduled Visit and "Not yet scheduled" for one without', async () => {
		await renderWithFixtureResponder();

		// The fixture's own two rows (page.fixture.ts): visit-1 carries
		// scheduledAt, visit-2 carries none. The Practice's zone is New York
		// (EDT on this day) and the reader is in Tokyo (#2867): the cell
		// reads the Practice's day and clock, 10:30am, not Tokyo's 11:30pm.
		// 2027 is never the current year, so the year is always printed.
		await expect.element(visitsLog().getByText('Mon Mar 15, 2027, 10:30am', { exact: true })).toBeVisible();
		await expect.element(visitsLog().getByText('Not yet scheduled', { exact: true })).toBeVisible();
	});

	it('says once, above the Visits, which zone the times are in, to a reader in another (#2872)', async () => {
		await renderWithFixtureResponder();

		const note = "Times are in this Practice's time zone, Eastern Time.";
		await expect.element(testPage.getByLabelText('Visits').getByText(note)).toBeVisible();
		expect(testPage.getByText(note).elements()).toHaveLength(1);
	});

	it("prefills the Move drawer with the Practice's wall clock, not the reader's (#2872)", async () => {
		await renderWithFixtureResponder();

		await openMoveVisit(0);
		await expect.element(testPage.getByLabelText('Day', { exact: true })).toHaveValue('2027-03-15');
		await expect.element(testPage.getByLabelText('Time', { exact: true })).toHaveValue('10:30');
	});

	it('draws the Visits as a log under "Coming up" and "Earlier", with no table (#3030)', async () => {
		await renderWithFixtureResponder();

		await expect.element(visitsLog().getByRole('heading', { name: 'Coming up', level: 3 })).toBeVisible();
		await expect.element(visitsLog().getByRole('heading', { name: 'Earlier', level: 3 })).toBeVisible();
		expect(visitsLog().getByRole('table').elements()).toHaveLength(0);
		const entries = visitsLog().getByRole('listitem').filter({ has: testPage.getByRole('button', { name: /the Visit/ }) });
		expect(entries.elements()).toHaveLength(3);
	});

	it('says "No Visit scheduled." under "Coming up" when every Visit has happened (#3030)', async () => {
		await renderWithFixtureResponder((path, init) => {
			if (init !== undefined || !path.includes('/visits')) return;
			return Promise.resolve(
				jsonResponse({ upcoming: [], items: [visitRow('v-1', 'Aug Eighteen', '2026-08-03T15:00:00Z', '2026-08-18T15:00:00Z')], hasMore: false })
			);
		});

		await expect.element(visitsLog().getByText('No Visit scheduled.')).toBeVisible();
		await expect.element(visitsLog().getByText('Next:', { exact: false })).not.toBeInTheDocument();
	});

	it('takes focus on the Visit a Schedule row linked to (#2747)', async () => {
		const original = pageState.url;
		try {
			pageState.url = new URL('https://example.test/#visit-visit-2');
			await renderWithFixtureResponder();

			await expect.poll(() => document.activeElement?.id).toBe('visit-visit-2');
		} finally {
			pageState.url = original;
		}
	});

	it('reads on, a page at a time, to a Visit past the first page, and takes focus on it', async () => {
		const original = pageState.url;
		const requested: string[] = [];
		try {
			pageState.url = new URL('https://example.test/#visit-visit-9');
			await renderWithFixtureResponder((path) => {
				if (!path.includes('/visits')) return;
				requested.push(path);
				return Promise.resolve(
					jsonResponse(
						path.endsWith('/visits/list')
							? { upcoming: [], items: [arrivalVisit('visit-9')], hasMore: false }
							: { upcoming: [], items: [arrivalVisit('visit-8')], hasMore: true, nextCursor: 'c1' }
					)
				);
			});

			await expect.poll(() => document.activeElement?.id).toBe('visit-visit-9');
			expect(requested).toHaveLength(2);
		} finally {
			pageState.url = original;
		}
	});

	it('leaves focus alone when the linked Visit is not among the Visits', async () => {
		const original = pageState.url;
		try {
			pageState.url = new URL('https://example.test/#visit-elsewhere');
			await renderWithFixtureResponder();

			await expect.element(visitsLog().getByText('Not yet scheduled', { exact: true })).toBeVisible();
			expect(document.activeElement).toBe(document.body);
		} finally {
			pageState.url = original;
		}
	});

	it.each(['#contract-contract-1', '#void-request-request-1'])(
		'brings the Contract section to the top and focuses its heading when a list linked to %s',
		async (hash) => {
			const original = pageState.url;
			try {
				pageState.url = new URL(`https://example.test/${hash}`);
				const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
				await renderWithFixtureResponder();

				await expect.poll(() => document.activeElement?.id).toBe('contract-heading');
				expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
				scrollIntoView.mockRestore();
			} finally {
				pageState.url = original;
			}
		}
	);

	it('leaves focus alone when the address names no Contract', async () => {
		await renderWithFixtureResponder();

		await expect.element(testPage.getByRole('heading', { name: 'Visits', level: 2 })).toBeVisible();
		expect(document.activeElement?.id).not.toBe('contract-heading');
	});

	it("takes the form into the Visit's own entry, in the place of its note and its Buttons (#3030)", async () => {
		await renderWithFixtureResponder();

		await changeVisit(0);
		const heading = testPage.getByRole('heading', { name: 'Change the Visit', level: 4 });
		await expect.element(heading).toBeVisible();

		// Case 3 of svelte-tests.md: where the form sits among its siblings has no accessible signal.
		const entry = heading.element().closest('li')!;
		expect(entry.textContent).toContain('Anne-Marie Ochieng-Whitfield');
		expect(entry.textContent).not.toContain('Jordan Reyes');
		expect(entry.textContent).not.toContain('She asked a lot of questions');
	});

	it("sets an unscheduled Visit's schedule from its Change, and sends nothing for the fields left alone", async () => {
		const requests: { path: string; method?: string; body: unknown }[] = [];
		await renderWithFixtureResponder((path, init) => {
			if (!init?.method || init.method === 'GET') return;
			requests.push({ path, method: init.method, body: typeof init.body === 'string' ? sentJson(init) : undefined });
			return Promise.resolve(jsonResponse({ visitId: 'visit-2', scheduledAt: '2027-04-01T09:00:00Z' }));
		});

		// Jordan Reyes is visit-2, the fixture's unscheduled row (#250).
		await moveVisitTo(1, '2027-04-01', '09:00');

		await expect.poll(() => requests).toHaveLength(1);
		expect(defined(requests[0]).path).toContain('/visits/visit-2/schedule');
		expect(defined(requests[0]).body).toEqual({ scheduledAt: '2027-04-01T13:00:00.000Z' });
		// #1999: a save returns to the rows, and says what it did.
		await expect.element(testPage.getByText('Visit saved: Thu Apr 1, 2027, 9:00am.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Move the Visit', exact: true })).not.toBeInTheDocument();
	});

	it("clears a scheduled Visit's schedule from the Move drawer", async () => {
		const requests: { path: string; body: unknown }[] = [];
		await renderWithFixtureResponder((path, init) => {
			if (init?.method !== 'PATCH') return;
			requests.push({ path, body: typeof init.body === 'string' ? sentJson(init) : undefined });
			return Promise.resolve(jsonResponse({ visitId: 'visit-1' }));
		});

		await openMoveVisit(0);
		await testPage.getByRole('button', { name: 'Clear the day' }).click();

		await expect.poll(() => requests).toHaveLength(1);
		expect(defined(requests[0]).path).toContain('/visits/visit-1/schedule');
		expect(defined(requests[0]).body).toEqual({});
	});

	it('closes a change that changed nothing without sending anything', async () => {
		const writes: string[] = [];
		await renderWithFixtureResponder((path, init) => {
			if (init?.method && init.method !== 'GET') writes.push(path);
			return;
		});

		await changeVisit(0);
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
		expect(writes).toEqual([]);
	});

	it('holds one change open at a time, and the first one gives its note back', async () => {
		await renderWithFixtureResponder();

		await changeVisit(0);
		await expect.element(testPage.getByText('She asked a lot of questions', { exact: false })).not.toBeInTheDocument();
		// The first entry's note and Buttons are the form, so the next Change is the first Button left.
		await changeButtons().nth(0).click();
		await expect.element(testPage.getByRole('heading', { name: 'Change the Visit' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Change the Visit' }).elements()).toHaveLength(1);
		await expect.element(testPage.getByText('She asked a lot of questions', { exact: false })).toBeVisible();
	});

	it('keeps the Visit as it was when a change is canceled', async () => {
		await renderWithFixtureResponder();

		await changeVisit(0);
		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
		await expect.element(testPage.getByText('She asked a lot of questions', { exact: false })).toBeVisible();
		// #2103: back on the Button that opened it, not on the page.
		await expect.element(changeButtons().nth(0)).toHaveFocus();
	});

	it('says what was refused, keeps the form open, and reads the rows again for what was already written', async () => {
		let visitReads = 0;
		await renderWithFixtureResponder((path, init) => {
			if (!init && path.includes('/visits')) visitReads += 1;
			if (init?.method === 'PATCH' && path.endsWith('/timing')) return Promise.resolve(jsonResponse({}));
			if (init?.method === 'PATCH' && path.endsWith('/notes')) {
				return Promise.resolve(jsonResponse('notes are down', 500));
			}
			return;
		});
		await expect.poll(() => visitReads).toBe(1);

		await changeVisit(1);
		await testPage.getByLabelText('How long it lasted', { exact: true }).fill('45');
		await testPage.getByLabelText('Notes', { exact: true }).fill('First check-in went well.');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await expect.element(testPage.getByText('notes are down').first()).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Save changes' })).toBeVisible();
		await expect.poll(() => visitReads).toBe(2);
	});

	it('shows the automatic intake -> active move after a Visit is scheduled, without a reload', async () => {
		// #895 / ADR-0015: the BFF activates the Engagement itself in the
		// same transaction as the scheduling write, and neither Visit
		// endpoint answers with the new status -- so the hub re-reads the
		// Engagement rather than leaving "Getting started" on screen.
		await renderWithFixtureResponder(
			(path, init) => {
				if (init?.method === 'PATCH' && path.endsWith('/schedule')) {
					return Promise.resolve(
						jsonResponse({ visitId: 'visit-2', scheduledAt: '2027-04-01T09:00:00Z' })
					);
				}
				if (!init && path.endsWith(`/engagements/${fixture.params.engagementId}`)) {
					return Promise.resolve(
						jsonResponse({ ...fixtureDetail, status: 'active', statusMoves: ['completed'] })
					);
				}
				return;
			},
			{ ...fixtureDetail, status: 'intake', statusMoves: ['active', 'completed'] }
		);

		await backToPanels();
		await expect.element(statusLine().getByText('Intake', { exact: true })).toBeVisible();
		await openSection('Visits');

		await moveVisitTo(1, '2027-04-01', '09:00');

		await backToPanels();
		await expect.element(statusLine().getByText('Active', { exact: true })).toBeVisible();
	});

	it('creates a Visit already scheduled from the Add a Visit drawer', async () => {
		const requests: { path: string; body: unknown }[] = [];
		await renderWithFixtureResponder((path, init) => {
			if (init?.method !== 'POST' || !path.endsWith('/visits')) return;
			requests.push({ path, body: typeof init.body === 'string' ? sentJson(init) : undefined });
			return Promise.resolve(jsonResponse({ visitId: 'visit-3', staffId: 'staff-1', notifiedStaffIds: [] }, 201));
		});

		await testPage.getByRole('button', { name: 'Add a Visit' }).click();
		await visitPicker().selectOptions('Jordan Reyes');
		await testPage.getByLabelText('Day', { exact: true }).fill('2027-05-20');
		await testPage.getByLabelText('Time', { exact: true }).fill('10:15');
		await testPage.getByRole('button', { name: 'Add Visit' }).click();

		await expect.poll(() => requests).toHaveLength(1);
		expect(defined(requests[0]).path).toContain('/visits');
		expect(defined(requests[0]).body).toEqual({
			scheduledAt: '2027-05-20T14:15:00.000Z',
			staffId: 'staff-2'
		});
		await expect.element(testPage.getByText('The Visit for Jordan Reyes is added.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add a Visit' })).toHaveFocus();
	});

	// #2540: the Doula a new Visit names is emailed, and the line says so.
	it('says the Doula a new Visit names was emailed', async () => {
		await renderWithFixtureResponder((path, init) => {
			if (init?.method !== 'POST' || !path.endsWith('/visits')) return;
			return Promise.resolve(
				jsonResponse({ visitId: 'visit-3', staffId: 'staff-2', notifiedStaffIds: ['staff-2'] }, 201)
			);
		});

		await testPage.getByRole('button', { name: 'Add a Visit' }).click();
		await visitPicker().selectOptions('Jordan Reyes');
		await testPage.getByRole('button', { name: 'Add Visit' }).click();

		await expect
			.element(testPage.getByText('The Visit for Jordan Reyes is added. We emailed Jordan Reyes to say so.'))
			.toBeVisible();
	});

	it('says why an add was refused, in the add form', async () => {
		await renderWithFixtureResponder((path, init) =>
			init?.method === 'POST' && path.endsWith('/visits')
				? Promise.resolve(jsonResponse('visits are down', 500))
				: undefined
		);

		await testPage.getByRole('button', { name: 'Add a Visit' }).click();
		await testPage.getByRole('button', { name: 'Add Visit' }).click();

		await expect.element(testPage.getByText('visits are down').first()).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(testPage.getByText('visits are down')).not.toBeInTheDocument();
		// #2103: back on the opener, not on the page.
		await expect.element(testPage.getByRole('button', { name: 'Add a Visit' })).toHaveFocus();
	});

	it('lists those coming up and the unscheduled ones under "Coming up", then every earlier one under "Earlier" (#1999, #3030)', async () => {
		await renderWithFixtureResponder((path, init) => {
			if (init !== undefined || !path.includes('/visits')) return;
			// Newest logged first, the order the BFF pages in (#446).
			return Promise.resolve(
				jsonResponse({
					upcoming: [
						visitRow('v-1', 'Nov Fifth', '2026-08-01T15:00:00Z', '2099-11-05T15:00:00Z'),
						visitRow('v-3', 'Logged Last', '2026-09-01T15:00:00Z')
					],
					items: [visitRow('v-2', 'Aug Eighteen', '2026-08-03T15:00:00Z', '2026-08-18T15:00:00Z')],
					hasMore: false
				})
			);
		});

		await expect.element(visitsLog().getByText('Logged Last').first()).toBeVisible();
		const names = ['Coming up', 'Earlier', 'Nov Fifth', 'Aug Eighteen', 'Logged Last'];
		const order = [...visitsLog().getByRole('heading', { level: 3 }).elements(), ...visitsLog().getByRole('listitem').elements()]
			.toSorted((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
			.map((element) => names.find((name) => element.textContent.includes(name)));
		expect(order).toEqual(['Coming up', 'Nov Fifth', 'Logged Last', 'Earlier', 'Aug Eighteen']);
	});
});

// #251: a Visit's own free-text notes, staff-writable in place.
describe('the Visits section notes control (#251)', () => {
	beforeEach(atVisits);
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it("shows a Visit's own notes, and the empty-state text for one that has never had any", async () => {
		await renderWithFixtureResponder();

		await expect
			.element(
				visitsLog().getByText(
					'She asked a lot of questions about pain management options and wants to keep her options open rather than commit to an unmedicated birth ahead of time. Her partner is nervous about the hospital transfer distance and would like a practice run of the drive before the due date. Follow up next visit on the birth plan draft she is writing.',
					{ exact: true }
				)
			)
			.toBeVisible();
		expect(visitsLog().getByText('No notes yet.').elements()).toHaveLength(0);
	});

	it('offers "Write notes" where a Visit has none, and "Change" where it has some (#3030)', async () => {
		await renderWithFixtureResponder();

		await expect.element(visitsLog().getByRole('button', { name: 'Write notes' })).toBeVisible();
		expect(visitsLog().getByRole('button', { name: 'Change the Visit' }).elements()).toHaveLength(2);
		expect(visitsLog().getByRole('button', { name: 'Write notes' }).elements()).toHaveLength(1);
	});

	it('saves notes for a Visit without any from its Change', async () => {
		const requests: { path: string; body: unknown }[] = [];
		await renderWithFixtureResponder((path, init) => {
			if (init?.method !== 'PATCH' || !path.endsWith('/notes')) return;
			requests.push({ path, body: typeof init.body === 'string' ? sentJson(init) : undefined });
			return Promise.resolve(jsonResponse({ visitId: 'visit-2', notes: 'First check-in went well.' }));
		});

		// Jordan Reyes is visit-2, the fixture's row with no prior notes.
		await changeVisit(1);
		await testPage.getByLabelText('Notes', { exact: true }).fill('First check-in went well.');
		await testPage.getByRole('button', { name: 'Save changes' }).click();

		await expect.poll(() => requests).toHaveLength(1);
		expect(defined(requests[0]).path).toContain('/visits/visit-2/notes');
		expect(defined(requests[0]).body).toEqual({ notes: 'First check-in went well.' });
	});
});

// #281: a Visit's derived type, rendered as its own column with the
// human label rather than the raw enum value the BFF sends (#262).
describe('the Visits section Type column (#281)', () => {
	beforeEach(atVisits);
	it("renders each Visit's derived type as its human label", async () => {
		await renderWithFixtureResponder();

		// The fixture's own two rows (page.fixture.ts): visit-1 is
		// 'postpartum', visit-2 is 'prenatal'. Neither raw enum value
		// ('postpartum'/'prenatal' as sent) collides with its own label
		// here, but the label is what a Doula reads, not the wire value.
		await expect.element(visitsLog().getByText(/^Postpartum, Anne-Marie/)).toBeVisible();
		await expect.element(visitsLog().getByText(/^Prenatal, Jordan Reyes/)).toBeVisible();
	});
});

// #841: each SectionState is its own instance, so one section's failure
// must not touch another's -- proved here rather than by the default
// "everything answers 403" mock every other test in this file uses, since
// that shows every section failing at once, not one failing independently.
describe('a section fails on its own, independent of the others (#841)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it("shows the Contract section's own failure while Visits still renders its fixture row", async () => {
		await testPage.viewport(3200, 900);
		const respond = toApiResponder(fixture);
		apiFetchWithSession.mockImplementation((path: string) =>
			path.endsWith('/contract') ? Promise.resolve(jsonResponse('contract is down', 500)) : respond(path)
		);

		await render(Page, {
			data: { ...fixtureDetail, session: sessionFor() }
		});
		await openSection('Visits');

		// Scoped to the Visits section by its own label: the fixture's
		// Visit's staffName also appears in the reassign row's
		// visually-hidden name and, once Activity's own fixture entry
		// loads, in that section too -- an unscoped query is ambiguous.
		await expect
			.element(visitsLog().getByText(/^Postpartum, Anne-Marie Ochieng-Whitfield/))
			.toBeVisible();
		await openSection('Contract');
		await expect.element(testPage.getByText('We could not load the Contract.')).toBeVisible();
	});
});

// #2258: the sections read at once, not one after another, and each says
// it is loading until its own read lands rather than drawing empty.
async function renderWithHeldReads(roles: string[]) {
	await testPage.viewport(3200, 900);
	apiFetchWithSession.mockImplementation(() => new Promise(() => {}));
	await render(Page, {
		data: { ...fixtureDetail, hasCarePlan: true, hasBirthPlan: true, session: sessionFor(roles) }
	});
}

describe('the sections read at once and say they are loading (#2258)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('asks for every section before any answers', async () => {
		await renderWithHeldReads(['owner']);

		await expect.poll(() => apiFetchWithSession.mock.calls.length).toBeGreaterThanOrEqual(10);
		const paths = apiFetchWithSession.mock.calls.map(([path]) => String(path));
		for (const read of ['/visits', '/messages', '/activity', '/contract', '/plans/']) {
			expect(paths.some((path) => path.includes(read))).toBe(true);
		}
	});

	it('says Visits, Messages and Activity are loading, never that they are empty', async () => {
		await renderWithHeldReads(['owner']);

		await openSection('Visits');
		await expect.element(testPage.getByRole('status', { name: 'Loading the Visits' })).toBeInTheDocument();
		await expect.element(testPage.getByText('No Visits yet.')).not.toBeInTheDocument();
		for (const name of ['Loading the Messages', 'Loading the Activity']) {
			await openSection(name.replace('Loading the ', ''));
			await expect.element(testPage.getByRole('status', { name })).toBeInTheDocument();
		}
		await expect.element(testPage.getByText('No Visits yet.')).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Nothing has happened yet.')).not.toBeInTheDocument();
	});

	it('names the Offers section for an Owner before its read lands', async () => {
		await renderWithHeldReads(['owner']);
		await openSection('Offers');

		await expect.element(testPage.getByRole('status', { name: 'Loading the Offers' })).toBeInTheDocument();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Offers' })).toBeInTheDocument();
	});

	it("says why when an Owner's Offers read fails, rather than loading for ever", async () => {
		await testPage.viewport(3200, 900);
		const respond = toApiResponder(fixture);
		apiFetchWithSession.mockImplementation((path: string) =>
			path.endsWith('/offers') ? Promise.reject(new Error('Offers are down')) : respond(path)
		);
		await render(Page, { data: { ...fixtureDetail, session: sessionFor(['owner']) } });
		await openSection('Offers');

		await expect.element(testPage.getByText('We could not load the Offers.')).toBeVisible();
		await expect.element(testPage.getByRole('status', { name: 'Loading the Offers' })).not.toBeInTheDocument();
	});

	it('draws no Offers section for a Doula, whom its read refuses', async () => {
		await renderWithHeldReads(['doula']);

		await expect
			.element(testPage.getByRole('link', { name: /^Visits/ }))
			.toBeVisible();
		expect(
			testPage.getByRole('link', { name: /^Offers/ }).elements()
		).toHaveLength(0);
	});
});

function pdfBlobResponse(): Response {
	return new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' }), { status: 200 });
}

// #302: the Practice-side download rides ContractStatus.svelte's own
// onDownloadPdf prop (its own spec covers the click/error mechanics), so
// what this page owns is deciding whether that prop is passed at all --
// Owner/Admin per the endpoint's own OwnerAndAdmin gate (ADR-0008's money
// row), never rendered for a role the endpoint would 403.
// #255: the Client's portal-invite state, shown as standing information
// on the summary, and the Contract section's own block while she has
// never been invited.
/*
 * The fixture's Contract, back in draft (#885). A draft is not this
 * route's happy path -- the fixture ships the signed Contract, the one
 * status that renders the section's own controls -- so it is written as a
 * departure from the fixture rather than as a second Contract of its own
 * (`.claude/rules/svelte-tests.md`). The two fields only a signed
 * Contract can carry are dropped rather than overwritten: a draft has no
 * price change to report and no void to have been asked for. hasSignedPdf
 * goes back to false with them: an Engagement whose only Contract is this
 * Draft has no signed PDF anywhere, and leaving the fixture's true would
 * put a download control into every test below that means a plain Draft.
 */
function draftOf(overrides: Partial<Contract> = {}): Contract {
	const draft: Contract = { ...fixtureContract, status: 'draft', hasSignedPdf: false };
	delete draft.amountChangedAt;
	delete draft.voidRequests;
	return { ...draft, ...overrides };
}

describe("the Client's portal-invite state and the Contract section's block (#255)", () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	// Every merge field already filled, so #258's own completeness block
	// never engages here -- this block is only about #255's precondition.
	const draftContract = draftOf();

	it('withholds Send Contract while the invite is refused, as never invited does', async () => {
		await setupWithContract(
			() => mockContract(draftContract),
			{ ...fixtureDetail, clientPortalInviteStatus: 'refused' }
		);
		await openSection('Contract');

		await expect
			.element(testPage.getByText(/signs in through another record, so cannot sign a Contract sent from this one/).first())
			.toBeVisible();
		expect(testPage.getByRole('button', { name: 'Send Contract' }).elements()).toHaveLength(0);
	});

	// An invite that expired, was withdrawn or never arrived cannot bring
	// her to a Contract, so Send waits for a new one, as the server does.
	it('withholds Send Contract while the invite has expired, and asks for a new one', async () => {
		await setupWithContract(
			() => mockContract(draftContract),
			{ ...fixtureDetail, clientPortalInviteStatus: 'expired' }
		);
		await openSection('Contract');
		await expect.element(testPage.getByText(/Invite this Client to sign in again before sending the Contract/)).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Send Contract' }).elements()).toHaveLength(0);
	});

	// A withheld send is absent, never disabled (govuk-alignment.md, the
	// Button row): the Notice is the reason (#2004).
	it('withholds Send Contract and names the ordering while the Client has never been invited', async () => {
		await setupWithContract(() => mockContract(draftContract));
		await openSection('Contract');

		await expect
			.element(testPage.getByText(/invite this client to sign in before sending the contract/i))
			.toBeVisible();
		expect(testPage.getByRole('button', { name: 'Send Contract' }).elements()).toHaveLength(0);
	});

	it('enables Send Contract once the Client has a pending or accepted invite', async () => {
		await setupWithContract(
			() => mockContract(draftContract),
			{ ...fixtureDetail, clientPortalInviteStatus: 'invited', clientPortalInviteDelivery: 'pending' }
		);
		await openSection('Contract');

		await expect.element(testPage.getByRole('button', { name: 'Send Contract' })).toBeEnabled();
		expect(
			testPage
				.getByText(/invite this client to sign in before sending the contract/i)
				.elements()
		).toHaveLength(0);
	});

	async function setupDraftWithInvite(invite: () => Response, detail: Detail = fixtureDetail) {
		await setupWithContract(
			() =>
				respondFromFixture((path) => {
					if (path.endsWith('/portal-invite')) return invite();
					if (path.endsWith('/contract/send')) return jsonResponse(draftOf({ status: 'sent' }));
					return path.endsWith('/contract') ? jsonResponse(draftContract) : undefined;
				}),
			detail
		);
		await openSection('Contract');
	}

	it('invites from the Contract tab, says so there, then sends the Draft (#3767)', async () => {
		await setupDraftWithInvite(invited);

		await inviteButton().click();

		await expect
			.element(contractRegion().getByRole('status').filter({ hasText: /is invited to sign in\./ }))
			.toHaveFocus();
		await expect.element(contractRegion().getByText(/accept-invite#token=token-1/)).toBeVisible();
		expect(inviteButton().elements()).toHaveLength(0);
		expect(contractRegion().getByText(/before sending the Contract/).elements()).toHaveLength(0);

		await contractRegion().getByRole('button', { name: 'Send Contract' }).click();

		await expect.element(contractRegion().getByRole('status').filter({ hasText: 'Contract sent.' })).toHaveFocus();
		expect(testPage.getByText(/is invited to sign in\./).elements()).toHaveLength(0);
	});

	it('says why beside the invite when it is refused, and still withholds Send Contract (#3767)', async () => {
		await setupDraftWithInvite(() => jsonResponse({ message: 'This email address is blocked.' }, 409));

		await inviteButton().click();

		await expect.element(contractRegion().getByText('This email address is blocked.')).toBeVisible();
		await expect.element(inviteButton()).toBeVisible();
		expect(contractRegion().getByRole('button', { name: 'Send Contract' }).elements()).toHaveLength(0);
	});

	it('offers a new invite on a Draft whose last one expired (#3767)', async () => {
		await setupDraftWithInvite(invited, { ...fixtureDetail, clientPortalInviteStatus: 'expired' });

		await expect.element(inviteButton()).toBeVisible();
	});

	it('asks for an email address first on a Draft, with one notice and no invite (#3767)', async () => {
		await setupDraftWithInvite(invited, { ...fixtureDetail, clientHasEmail: false });

		await expect
			.element(contractRegion().getByText('This Client has no email address on file. Add one before inviting this Client to sign in.'))
			.toBeVisible();
		expect(contractRegion().getByText(/before sending the Contract/).elements()).toHaveLength(0);
		expect(inviteButton().elements()).toHaveLength(0);
	});
});

/*
 * The fixture answering every path it knows, with one path answered
 * differently (#885). `toApiResponder` beside its own
 * `mockImplementation` had been written out four times in this file by
 * the time the fixture grew a Contract of its own -- four chances for one
 * of them to consult the fixture first and shadow its own override.
 */
function respondFromFixture(override?: (path: string) => Response | undefined) {
	const respond = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string) =>
		Promise.resolve(override?.(path) ?? respond(path))
	);
}

// Answers the Practice-side GET .../contract with `contract`, letting
// every other section respond from the fixture as normal -- shared by
// the #255, #258 and #1119 describe blocks, each through `setupWithContract`.
function mockContract(contract: Contract) {
	respondFromFixture((path) => (path.endsWith('/contract') ? jsonResponse(contract) : undefined));
}

// #2004: the Contract's text is behind a disclosure, closed.
async function openContractText() {
	await testPage.getByText('Read the Contract text').click();
}

describe("the Contract's merge-field completeness block and filled-text render (#258)", () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	// clientPortalInviteStatus: 'accepted' throughout, so #255's own block
	// never engages here -- this block is only about #258's own precondition.
	it('renders the Contract prose with merge values substituted, on the Staff side', async () => {
		await setupWithContract(
			() => mockContract(draftOf()),
			{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' }
		);
		await openSection('Contract');

		// The substitution is what is asserted, so the expected text is
		// built from the fixture's own values rather than restated: the
		// two placeholders either side of "between … and …" have to have
		// been replaced by the Practice's name and the Client's. The text is
		// behind its disclosure, closed (#2004).
		await openContractText();
		await expect
			.element(
				testPage.getByText(
					`between ${fixtureContract.values.practice_name} and ${fixtureContract.values.client_name}`,
					{ exact: false }
				)
			)
			.toBeVisible();
	});

	it('withholds Send Contract and names the blank fields while any merge field is unfilled', async () => {
		await setupWithContract(
			() => mockContract(draftOf({ values: { ...fixtureContract.values, practice_name: '' } })),
			{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' }
		);
		await openSection('Contract');

		await expect
			.element(
				testPage.getByText(/fill in every merge field before sending the contract\. missing: practice name\./i)
			)
			.toBeVisible();
		expect(testPage.getByRole('button', { name: 'Send Contract' }).elements()).toHaveLength(0);
	});

	it('enables Send Contract once every merge field has a value', async () => {
		await setupWithContract(
			() => mockContract(draftOf()),
			{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' }
		);
		await openSection('Contract');

		await expect.element(testPage.getByRole('button', { name: 'Send Contract' })).toBeEnabled();
	});

	// #1776: a Practice's template can hold no merge field at all. The BFF
	// answers such a Contract with `mergeFields: []`, and the page must
	// render it with nothing to fill in rather than fail.
	it('renders a Contract whose prose holds no merge field, with Send Contract enabled', async () => {
		const prose = 'This agreement has no fields to fill in.';
		await setupWithContract(
			() => mockContract(draftOf({ prose, mergeFields: [], values: {} })),
			{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' }
		);
		await openSection('Contract');

		await openContractText();
		await expect.element(testPage.getByText(prose)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Send Contract' })).toBeEnabled();
		expect(testPage.getByText(/fill in every merge field/i).elements()).toHaveLength(0);
	});
});

// #1876: Save sends only the merge fields ContractForm offers for editing,
// and price is never one of them, so a Draft with no other merge field has
// nothing to save. The page must not offer a Save control that does nothing.
describe('the Save Contract control on a Draft with no editable merge field (#1876)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('does not offer Save Contract when the Draft holds no merge field', async () => {
		await setupWithContract(
			() => mockContract(draftOf({ prose: 'This agreement has no fields to fill in.', mergeFields: [], values: {} })),
			{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' }
		);
		await openSection('Contract');

		await expect.element(testPage.getByRole('button', { name: 'Send Contract' })).toBeEnabled();
		expect(testPage.getByRole('button', { name: 'Save Contract' }).elements()).toHaveLength(0);
	});

	it('does not offer Save Contract when price is the only merge field', async () => {
		await setupWithContract(
			() =>
				mockContract(
					draftOf({ prose: 'The fee is {{price}}.', mergeFields: ['price'], values: { price: '$1,200.00' } })
				),
			{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' }
		);
		await openSection('Contract');

		await expect.element(testPage.getByRole('button', { name: 'Send Contract' })).toBeEnabled();
		expect(testPage.getByRole('button', { name: 'Save Contract' }).elements()).toHaveLength(0);
	});

	it('offers Save Contract when the Draft holds an editable merge field, once its change is opened', async () => {
		await setupWithContract(
			() => mockContract(draftOf()),
			{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' }
		);
		await openSection('Contract');

		await testPage.getByRole('button', { name: 'Change the Draft Contract' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Save Contract' })).toBeVisible();
	});
});

// #2004: the Contract is facts first; a Draft's merge fields are a form
// only when asked, which edits a copy, and a save or a send returns to
// the facts with a status that takes focus.
describe('the Contract read first, and its change only when asked (#2004)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	const accepted = { ...fixtureDetail, clientPortalInviteStatus: 'accepted' as const };

	it('shows the status and fee as rows and no field, with the text behind a closed disclosure', async () => {
		await setupWithContract(() => mockContract(draftOf()), accepted);
		await openSection('Contract');

		await expect.element(testPage.getByText('Not sent yet')).toBeVisible();
		await expect.element(testPage.getByText(defined(fixtureContract.values.price))).toBeVisible();
		expect(testPage.getByRole('textbox', { name: 'Scope of service' }).elements()).toHaveLength(0);
		await expect.element(testPage.getByText('Read the Contract text')).toBeVisible();
	});

	it('opens the merge fields with the form heading focused, and Cancel keeps what was saved', async () => {
		await setupWithContract(() => mockContract(draftOf()), accepted);
		await openSection('Contract');

		await testPage.getByRole('button', { name: 'Change the Draft Contract' }).click();
		await expect.element(testPage.getByRole('heading', { level: 3, name: 'Change the Draft Contract' })).toHaveFocus();
		await testPage.getByLabelText('Scope of service').fill('Something else');
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		// #2103: back on the opener, not on the page.
		await expect.element(testPage.getByRole('button', { name: 'Change the Draft Contract' })).toHaveFocus();
		await testPage.getByRole('button', { name: 'Change the Draft Contract' }).click();

		await expect
			.element(testPage.getByLabelText('Scope of service'))
			.toHaveValue(fixtureContract.values.scope_of_service);
	});

	it('saves only the edited fields, returns to the facts and says so, focused', async () => {
		await setupWithContract(() => {
			const respond = toApiResponder(fixture);
			apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
				if (path.endsWith('/contract') && init?.method === 'PUT') {
					return Promise.resolve(jsonResponse(draftOf({ values: { ...fixtureContract.values, scope_of_service: 'Two visits' } })));
				}
				if (path.endsWith('/contract')) return Promise.resolve(jsonResponse(draftOf()));
				return respond(path);
			});
		}, accepted);
		await openSection('Contract');

		await testPage.getByRole('button', { name: 'Change the Draft Contract' }).click();
		await testPage.getByLabelText('Scope of service').fill('Two visits');
		await testPage.getByRole('button', { name: 'Save Contract' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Contract saved.' })).toHaveFocus();
		expect(testPage.getByRole('button', { name: 'Save Contract' }).elements()).toHaveLength(0);
		const put = apiFetchWithSession.mock.calls.find(([, init]) => init?.method === 'PUT');
		const sent = JSON.parse((put![1] as RequestInit).body as string) as { values: Record<string, string> };
		expect(sent.values.scope_of_service).toBe('Two visits');
		expect(sent.values).not.toHaveProperty('price');
	});

	it('keeps the form open beside the refusal when a save is refused', async () => {
		await setupWithContract(() => {
			const respond = toApiResponder(fixture);
			apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
				if (path.endsWith('/contract') && init?.method === 'PUT') {
					return Promise.resolve(jsonResponse('contract is no longer a draft', 409));
				}
				if (path.endsWith('/contract')) return Promise.resolve(jsonResponse(draftOf()));
				return respond(path);
			});
		}, accepted);
		await openSection('Contract');

		await testPage.getByRole('button', { name: 'Change the Draft Contract' }).click();
		await testPage.getByRole('button', { name: 'Save Contract' }).click();

		await expect.element(testPage.getByText('contract is no longer a draft')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Save Contract' })).toBeVisible();
	});

	it('sends the Contract and says so, focused', async () => {
		await setupWithContract(() => {
			const respond = toApiResponder(fixture);
			apiFetchWithSession.mockImplementation((path: string) => {
				if (path.endsWith('/contract/send')) return Promise.resolve(jsonResponse(draftOf({ status: 'sent' })));
				if (path.endsWith('/contract')) return Promise.resolve(jsonResponse(draftOf()));
				return respond(path);
			});
		}, accepted);
		await openSection('Contract');

		await testPage.getByRole('button', { name: 'Send Contract' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Contract sent.' })).toHaveFocus();
		await expect.element(contractRegion().getByText(`Waiting for ${accepted.clientName}`)).toBeVisible();
	});

	it('sends a sent Contract again and shows the latest send and the first one (#2951)', async () => {
		const sentLongAgo = { at: '2020-01-02T15:00:00Z', by: 'Dee Whitlock' };
		const reminded = { at: new Date().toISOString(), by: 'Dee Whitlock', delivery: 'queued' as const };
		await setupWithContract(() => {
			const respond = toApiResponder(fixture);
			apiFetchWithSession.mockImplementation((path: string) => {
				if (path.endsWith('/contract/remind')) {
					return Promise.resolve(jsonResponse(draftOf({ status: 'sent', sent: sentLongAgo, reminded, canRemindOn: '2099-01-02' })));
				}
				if (path.endsWith('/contract')) return Promise.resolve(jsonResponse(draftOf({ status: 'sent', sent: sentLongAgo, canRemind: true })));
				return respond(path);
			});
		}, accepted);
		await openSection('Contract');

		await testPage.getByRole('button', { name: 'Send it again' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Sent again.' })).toBeVisible();
		await expect.element(testPage.getByText(/^First sent /)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Send it again' })).not.toBeInTheDocument();
	});

	it.each(Object.entries(REMIND_WITHHELD_WORDS))('says why Remind is withheld: %s (#2981)', async (reason, words) => {
		const sentLongAgo = { at: '2020-01-02T15:00:00Z', by: 'Dee Whitlock' };
		await setupWithContract(() => {
			const respond = toApiResponder(fixture);
			apiFetchWithSession.mockImplementation((path: string) =>
				path.endsWith('/contract')
					? Promise.resolve(jsonResponse(draftOf({ status: 'sent', sent: sentLongAgo, remindWithheld: reason as RemindWithheld })))
					: respond(path)
			);
		}, accepted);
		await openSection('Contract');

		await expect.element(testPage.getByText(words.sentence)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Send it again' })).not.toBeInTheDocument();
	});

	it('opens a new Draft at its merge fields', async () => {
		await setupWithContract(() => {
			mockNoContract(birthRateOnly);
			const fromFixture = apiFetchWithSession.getMockImplementation()!;
			apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
				path.endsWith('/contract') && init?.method === 'POST'
					? Promise.resolve(jsonResponse(draftOf()))
					: fromFixture(path, init)
			);
		}, fixtureDetail, ownerSession);
		await openSection('Contract');

		await testPage.getByRole('button', { name: 'Create a Draft Contract' }).click();

		await expect.element(testPage.getByRole('heading', { level: 3, name: 'Change the Draft Contract' })).toHaveFocus();
	});
});

const says = (words: string) => testPage.getByRole('status').filter({ hasText: words });

describe('a status goes when the person leaves its tab, or at the next act (#3755)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	const started = `Work with ${fixtureDetail.clientName} started.`;

	async function saveContract() {
		await setupWithContract(
			() => {
				const respond = toApiResponder(fixture);
				apiFetchWithSession.mockImplementation((path: string) =>
					/\/contract(\/send)?$/.test(path) ? Promise.resolve(jsonResponse(draftOf())) : respond(path)
				);
			},
			{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' as const }
		);
		await openSection('Contract');
		await testPage.getByRole('button', { name: 'Change the Draft Contract' }).click();
		await testPage.getByRole('button', { name: 'Save Contract' }).click();
		await expect.element(says('Contract saved.')).toBeVisible();
	}

	it('does not say "Contract saved." again on returning to the Contract', async () => {
		await saveContract();

		await openSection('Birth Plan');
		await openSection('Contract');

		await expect.element(testPage.getByText('Not sent yet')).toBeVisible();
		await expect.element(testPage.getByText('Contract saved.')).not.toBeInTheDocument();
	});

	it('stops saying it once another act on the record is written', async () => {
		await saveContract();

		noteWrite('/api/practices/practice-1/engagements/engagement-1/visits');

		await expect.element(testPage.getByText('Contract saved.')).not.toBeInTheDocument();
		await expect.element(testPage.getByText('Not sent yet')).toBeVisible();
	});

	it('gives way to the next act that says something', async () => {
		await saveContract();

		await testPage.getByRole('button', { name: 'Send Contract' }).click();

		await expect.element(says('Contract sent.')).toBeVisible();
		await expect.element(testPage.getByText('Contract saved.')).not.toBeInTheDocument();
	});

	it('keeps the arrival status while the person moves about the record\'s own page', async () => {
		await setup(fixtureDetail, undefined, started);

		await goto('#activity');
		await goto('#messages');

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Messages' })).toHaveFocus();
		await expect.element(says(started)).toBeVisible();
	});

	it('says what started the work on arrival, and not after a tab is opened', async () => {
		await setup(fixtureDetail, undefined, started);
		await expect.element(says(started)).toBeVisible();

		await openSection('Contract');

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Contract' })).toBeVisible();
		await expect.element(testPage.getByText(started)).not.toBeInTheDocument();
	});
});

// #1885: no Contract yet, and the rates the page reads to decide whether
// "Create Draft Contract" is live. `rates` is the `/rates` answer, or a
// Response for a refusal; every other path is the fixture's.
function mockNoContract(rates: Rate[] | Response) {
	respondFromFixture((path) => {
		if (path.endsWith('/contract')) return jsonResponse('not found', 404);
		if (path.endsWith('/rates')) return Array.isArray(rates) ? jsonResponse({ rates }) : rates;
		return;
	});
}

const ownerSession = sessionFor(['owner']);
const birthRateOnly: Rate[] = [
	{ kind: 'birth', amountCents: 150_000 },
	{ kind: 'postpartum' }
];
const noRates: Rate[] = [
	{ kind: 'birth' },
	{ kind: 'postpartum' }
];

describe('Create Draft Contract with no rate for the Engagement kind (#1885)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('withholds Create Draft Contract and links an Owner to the Rates page', async () => {
		await setupWithContract(() => mockNoContract(noRates), fixtureDetail, ownerSession);
		await openSection('Contract');

		await expect
			.element(testPage.getByText('Your Practice has no birth rate yet, so you cannot create a Contract.'))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Set the birth rate' }))
			.toHaveAttribute('href', '/practices/practice-1/settings/rates?engagement=engagement-1');
		expect(testPage.getByRole('button', { name: 'Create a Draft Contract' }).elements()).toHaveLength(0);
	});

	it('tells a Doula who can set the rate, with no link to a page the Doula cannot use', async () => {
		await setupWithContract(() => mockNoContract(noRates), fixtureDetail, sessionFor(['doula']));
		await openSection('Contract');

		await expect
			.element(
				testPage.getByText(
					'Your Practice has no birth rate yet, so you cannot create a Contract. Ask an owner or admin to set one.'
				)
			)
			.toBeVisible();
		expect(testPage.getByRole('link', { name: 'Set the birth rate' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('button', { name: 'Create a Draft Contract' }).elements()).toHaveLength(0);
	});

	it('offers Create Draft Contract when the Engagement kind has a rate', async () => {
		await setupWithContract(() => mockNoContract(birthRateOnly), fixtureDetail, ownerSession);
		await openSection('Contract');

		await expect.element(testPage.getByRole('button', { name: 'Create a Draft Contract' })).toBeVisible();
		expect(testPage.getByText(/no birth rate yet/i).elements()).toHaveLength(0);
	});

	it('moves the block when the kind changes to one with no rate, with no second read', async () => {
		await setupWithContract(
			() => {
				mockNoContract(birthRateOnly);
				const fromFixture = apiFetchWithSession.getMockImplementation()!;
				apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
					path.endsWith('/kind') && init?.method === 'PUT'
						? Promise.resolve(jsonResponse({ kind: 'postpartum' }))
						: fromFixture(path, init)
				);
			},
			fixtureDetail,
			ownerSession
		);
		await openSection('Contract');
		await expect.element(testPage.getByRole('button', { name: 'Create a Draft Contract' })).toBeVisible();

		await openSection('Kind of care');
		await testPage.getByRole('group', { name: 'Kind of care' }).getByRole('radio', { name: 'Postpartum' }).click();

		await openSection('Contract');
		await expect
			.element(testPage.getByText('Your Practice has no postpartum rate yet, so you cannot create a Contract.'))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Set the postpartum rate' }))
			.toHaveAttribute('href', '/practices/practice-1/settings/rates?engagement=engagement-1');
		expect(testPage.getByRole('button', { name: 'Create a Draft Contract' }).elements()).toHaveLength(0);
	});

	it('withholds Create Draft Contract and shows the refusal when the rates do not load', async () => {
		await setupWithContract(
			() => mockNoContract(jsonResponse('rates are down', 500)),
			fixtureDetail,
			ownerSession
		);
		await openSection('Contract');

		await expect.element(testPage.getByText('rates are down')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Create a Draft Contract' }).elements()).toHaveLength(0);
	});
});

function contractRegion() {
	return testPage.getByRole('region', { name: 'Contract', exact: true });
}

function inviteButton() {
	return contractRegion().getByRole('button', { name: /^Invite .+ to sign in$/ });
}

function invited() {
	return jsonResponse({ clientPortalUserId: 'portal-user-1', inviteToken: 'token-1' }, 201);
}

// #2146: before there is a Contract, the page says what signing needs and
// where the money will appear.
describe('an Engagement with no Contract yet (#2146)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('shows the Superbills section to an Owner whatever state the Contract is in', async () => {
		await setupWithContract(() => mockNoContract(birthRateOnly), fixtureDetail, ownerSession);
		await openSection('Superbills');

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Superbills', exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('region', { name: 'Superbills', exact: true }).getByText('SB-9999').first()).toBeVisible();
	});

	it('says a never-invited Client signs in the portal, and offers the invite beside Create', async () => {
		await setupWithContract(() => mockNoContract(birthRateOnly), fixtureDetail, ownerSession);
		await openSection('Contract');

		await expect
			.element(contractRegion().getByText(/^No Contract yet\. .+ has no sign-in yet\.$/))
			.toBeVisible();
		await expect.element(contractRegion().getByRole('button', { name: /^Invite .+ to sign in$/ })).toBeVisible();
		await expect.element(contractRegion().getByRole('button', { name: 'Create a Draft Contract' })).toBeVisible();
	});

	it('offers no Contract to create for an erased Client (#2990)', async () => {
		await setupWithContract(
			() => mockNoContract(birthRateOnly),
			{ ...fixtureDetail, clientStanding: 'erased', clientHasEmail: false },
			ownerSession
		);
		await openSection('Contract');

		await expect.element(contractRegion().getByText('No Contract yet.')).toBeVisible();
		expect(contractRegion().getByRole('button', { name: 'Create a Draft Contract' }).elements()).toHaveLength(0);
	});

	it('says an erased Client was erased in the empty Contract section, once (#2994)', async () => {
		await setupWithContract(
			() => mockNoContract(birthRateOnly),
			{ ...fixtureDetail, clientStanding: 'erased', clientHasEmail: false },
			ownerSession
		);
		await openSection('Contract');

		await expect
			.element(contractRegion().getByText('This Client was erased, so nobody can be invited to sign in.'))
			.toBeVisible();
		expect(contractRegion().getByText(/no email address on file/).elements()).toHaveLength(0);
		expect(contractRegion().getByText(/has no sign-in yet/).elements()).toHaveLength(0);
	});

	it('says why the invite cannot be sent when the Client has no email address', async () => {
		await setupWithContract(
			() => mockNoContract(birthRateOnly),
			{ ...fixtureDetail, clientHasEmail: false },
			ownerSession
		);
		await openSection('Contract');

		expect(contractRegion().getByText(/has no sign-in yet/).elements()).toHaveLength(0);
		await expect
			.element(
				contractRegion().getByText('This Client has no email address on file. Add one before inviting this Client to sign in.')
			)
			.toBeVisible();
		expect(contractRegion().getByRole('button', { name: /^Invite .+ to sign in$/ }).elements()).toHaveLength(0);
		await expect.element(contractRegion().getByRole('button', { name: 'Create a Draft Contract' })).toBeVisible();
	});

	it('names the acceptance signing waits on once an invite is out', async () => {
		await setupWithContract(
			() => mockNoContract(birthRateOnly),
			{ ...fixtureDetail, clientPortalInviteStatus: 'invited', clientPortalInviteDelivery: 'sent' },
			ownerSession
		);
		await openSection('Contract');

		await expect
			.element(
				contractRegion().getByText(
					'The Contract can only be viewed and signed once this Client has set up Client sign-in.'
				)
			)
			.toBeVisible();
		await expect.element(contractRegion().getByRole('button', { name: /^Invite .+ to sign in$/ })).toBeVisible();
	});

	it('offers neither line nor invite to a Client who has a portal account', async () => {
		await setupWithContract(
			() => mockNoContract(birthRateOnly),
			{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' },
			ownerSession
		);
		await openSection('Contract');

		await expect.element(contractRegion().getByRole('button', { name: 'Create a Draft Contract' })).toBeVisible();
		expect(contractRegion().getByRole('button', { name: /^Invite .+ to sign in$/ }).elements()).toHaveLength(0);
		expect(contractRegion().getByText(/portal/).elements()).toHaveLength(0);
	});

	it('shows no action row with no email address and no rate', async () => {
		await setupWithContract(() => mockNoContract(noRates), { ...fixtureDetail, clientHasEmail: false }, ownerSession);
		await openSection('Contract');

		await expect.element(contractRegion().getByText('This Client has no email address on file. Add one before inviting this Client to sign in.')).toBeVisible();
		expect(contractRegion().getByRole('button').elements()).toHaveLength(0);
	});
});

// #2146: the order a Doula works in, Contract before the Visits.
describe('the note when work started (#2597)', () => {
	it('reads the note, who wrote it and when, in the Engagement', async () => {
		await setupWithContract(() => respondFromFixture(), fixtureDetail, ownerSession);
		await openSection('Kind of care');

		await expect.element(summaryCard().getByText('Note when work started')).toBeVisible();
		await expect.element(summaryCard().getByText(/Heard about us from her midwife/)).toBeVisible();
		await expect.element(summaryCard().getByText(/^Persephone Ochieng-Whitfield, /)).toBeVisible();
	});

	it('leaves the section out where no note was written', async () => {
		await setupWithContract(() => respondFromFixture(), { ...fixtureDetail, startNote: undefined }, ownerSession);
		await openSection('Kind of care');

		await expect.element(summaryCard().getByText(/^Started [A-Z]/)).toBeVisible();
		await expect.element(summaryCard().getByText('Note when work started')).not.toBeInTheDocument();
	});
});

describe('the order of the sections (#2146)', () => {
	it('draws the rows of the panels in one order, the page sections apart (#2991)', async () => {
		await setupWithContract(() => respondFromFixture(), fixtureDetail, ownerSession);
		// Offers and Doula fees are an Owner's or an Admin's, drawn once
		// each read lands.
		await openMore();
		await expect.element(testPage.getByRole('link', { name: /^Doula fees/ })).toBeVisible();

		const addresses = [...document.querySelectorAll('.record-panels a[href^="#"]')].map((row) => row.getAttribute('href'));
		expect(addresses).toEqual([
			'#visits',
			'#on-call',
			'#birth-plan',
			'#care-plan',
			'#birth-outcome',
			'#kind-of-care',
			'#contract',
			'#invoices',
			'#payer',
			'#superbills',
			'#claims',
			'#offers',
			'#doula-fees'
		]);
	});
});

/*
 * #885: the fixture's own Contract section, mounted the way the continuum
 * sweep mounts it -- the fixture's `respond` and the fixture's own
 * session, nothing overridden. The sweep asserts only that nothing needs
 * more room than it is given, so it stays green on a section that drew no
 * controls at all, which is what this route's fixture did while its
 * `/contract` answered a 404. This is the assertion that the subject the
 * sweep measures really does carry the section's controls.
 */
// At the conformance commitment itself (ADR-0024), not at a desk width:
// the criterion asks that these controls be there at 320px, and a screen
// that draws them only when it has room would satisfy a wider mount.
async function mountFixture() {
	await testPage.viewport(320, 900);
	respondFromFixture();
	await render(Page, { data: { ...fixtureDetail, session } });
}

describe("the fixture's own Contract section, as the sweep mounts it (#885)", () => {
	it("offers the section's Void and signed-PDF download controls", async () => {
		await mountFixture();
		await openSection('Contract');

		await expect
			.element(testPage.getByRole('button', { name: 'Download signed Contract (PDF)' }))
			.toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Void this Contract' })).toBeVisible();
	});

	it("reads back the Contract's price change and both of its void requests", async () => {
		await mountFixture();
		await openSection('Contract');

		await expect.element(testPage.getByText(/Price changed/)).toBeVisible();
		await expect.element(testPage.getByText(/^Void request declined:/)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Decline' })).toBeVisible();
	});
});

// The signed Contract is the fixture's own now (#885), so nothing here
// describes one: only the PDF path, which the fixture cannot answer
// because each test needs a different response from it.
function mockSignedContract(pdfResponse: Response) {
	respondFromFixture((path) => (path.endsWith('/contract/pdf') ? pdfResponse : undefined));
}

async function setupWithRoles(roles: string[], pdfResponse: Response, isContractor = false) {
	await testPage.viewport(3200, 900);
	mockSignedContract(pdfResponse);
	await render(Page, {
		data: { ...fixtureDetail, session: sessionFor(roles, 'staff-1', isContractor) }
	});
}

describe('the Contract PDF download is gated on the page (#302, amended by #969)', () => {
	it('offers the download to an Owner', async () => {
		await setupWithRoles(['owner'], pdfBlobResponse());
		await openSection('Contract');

		await expect
			.element(testPage.getByRole('button', { name: 'Download signed Contract (PDF)' }))
			.toBeVisible();
	});

	it('offers the download to an employed Doula (#969)', async () => {
		await setupWithRoles(['doula'], pdfBlobResponse());
		await openSection('Contract');

		await expect
			.element(testPage.getByRole('button', { name: 'Download signed Contract (PDF)' }))
			.toBeVisible();
	});

	it('does not render the download for a contractor Doula, the role the endpoint still refuses', async () => {
		await setupWithRoles(['doula'], pdfBlobResponse(), true);
		await openSection('Contract');

		await expect.element(testPage.getByText(/^Aug 14(, 2026)? as Anne-Marie Ochieng-Whitfield$/)).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Download signed Contract (PDF)' }).elements()).toHaveLength(0);
	});

	it('fetches the pdf path when an Owner clicks download', async () => {
		await setupWithRoles(['owner'], pdfBlobResponse());
		await openSection('Contract');
		await testPage.getByRole('button', { name: 'Download signed Contract (PDF)' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/engagements/engagement-1/contract/pdf');
	});

	it('reports a failed pdf fetch in words (#305 is what fails this locally/in CI)', async () => {
		await setupWithRoles(['owner'], new Response('signed PDF not found', { status: 500 }));
		await openSection('Contract');
		await testPage.getByRole('button', { name: 'Download signed Contract (PDF)' }).click();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('signed PDF not found');
	});
});

// #1119: the page passes the Contract's own hasSignedPdf through to
// ContractStatus, so the control follows the PDF rather than the status.
// Voiding a Contract used to take the Practice's copy of it off the
// screen, while the endpoint went on serving it (#299).
describe('the Contract PDF download survives a void (#1119)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('offers the download on a voided Contract whose signed PDF still exists', async () => {
		await setupWithContract(
			() => mockContract({ ...fixtureContract, status: 'voided', hasSignedPdf: true }),
			fixtureDetail,
			session
		);
		await openSection('Contract');

		await expect.element(testPage.getByText('No longer active')).toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Download signed Contract (PDF)' }))
			.toBeVisible();
	});

	it('offers no download on a voided Contract that was never signed', async () => {
		await setupWithContract(
			() => mockContract({ ...fixtureContract, status: 'voided', hasSignedPdf: false }),
			fixtureDetail,
			session
		);
		await openSection('Contract');

		await expect.element(testPage.getByText('No longer active')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Download signed Contract (PDF)' }).elements()).toHaveLength(0);
	});
});

// #1229: a fresh Draft (created after #72's recreate-after-void flow)
// beside an older signed-and-voided Contract used to read "Status: draft"
// next to the download control with nothing saying the PDF is the earlier
// Contract's, not the Draft's -- a reader could only conclude the Draft
// had somehow been signed.
describe('a recreated Draft names the PDF as a previous Contract\'s (#1229)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('names the earlier Contract on a fresh Draft beside an older signed-and-voided one', async () => {
		await setupWithContract(
			() => mockContract(draftOf({ hasSignedPdf: true })),
			fixtureDetail,
			session
		);
		await openSection('Contract');

		await expect.element(testPage.getByText('Not sent yet')).toBeVisible();
		await expect
			.element(testPage.getByText(PREVIOUS_CONTRACT_PDF_NOTICE))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Download signed Contract (PDF)' }))
			.toBeVisible();
	});

	it('puts the earlier Contract’s PDF and its notice under "Earlier Contract", not among the Draft’s acts', async () => {
		await setupWithContract(
			() =>
				mockContract(
					draftOf({
						hasSignedPdf: true,
						earlier: [{ id: 'earlier-1', voidedAt: '2026-11-09T15:00:00Z', voidedBy: 'Dee Whitlock', voidedByErasure: false }]
					})
				),
			fixtureDetail,
			session
		);
		await openSection('Contract');

		await expect.element(testPage.getByRole('heading', { name: 'Earlier Contract' })).toBeVisible();
		expect(testPage.getByText(PREVIOUS_CONTRACT_PDF_NOTICE).elements()).toHaveLength(1);
		expect(testPage.getByRole('button', { name: 'Download signed Contract (PDF)' }).elements()).toHaveLength(1);
		const heading = testPage.getByRole('heading', { name: 'Earlier Contract' }).element();
		const button = testPage.getByRole('button', { name: 'Download signed Contract (PDF)' }).element();
		expect(heading.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('adds no notice on a plain Draft with no signed PDF anywhere on the Engagement', async () => {
		await setupWithContract(() => mockContract(draftOf()), fixtureDetail, session);
		await openSection('Contract');

		await expect.element(testPage.getByText('Not sent yet')).toBeVisible();
		await expect
			.element(testPage.getByText(PREVIOUS_CONTRACT_PDF_NOTICE))
			.not.toBeInTheDocument();
	});
});

/*
 * #2260: once a Contract was voided, nothing on the page started the next
 * one, although the Invoices section said to and the API allows one
 * non-voided Contract beside voided ones (#72). The voided Contract's
 * section now offers Create a Draft Contract under the gates the first
 * one meets: a rate for the Engagement's kind.
 */
const voidedSigned: Contract = { ...fixtureContract, status: 'voided', hasSignedPdf: true };

// The voided Contract on the first read, `rates` on /rates, and a new
// Draft beside it on Create. The page reads the void's own answer, then
// the Draft's.
function mockVoidedThenNext(rates: Rate[], first: Contract = voidedSigned) {
	respondFromFixture((path) => {
		if (path.endsWith('/rates')) return jsonResponse({ rates });
		return;
	});
	const fromFixture = apiFetchWithSession.getMockImplementation()!;
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (path.endsWith('/contract/void')) return Promise.resolve(jsonResponse(voidedSigned));
		if (path.endsWith('/contract') && init?.method === 'POST') {
			return Promise.resolve(jsonResponse(draftOf({ hasSignedPdf: true })));
		}
		if (path.endsWith('/contract')) return Promise.resolve(jsonResponse(first));
		return fromFixture(path, init);
	});
}

describe('a voided Contract offers the next one (#2260)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it.each([
		{ reader: 'an Owner', readerSession: ownerSession },
		{ reader: 'an employee Doula', readerSession: sessionFor(['doula']) }
	])('offers $reader Create a Draft Contract beside the voided one', async ({ readerSession }) => {
		await setupWithContract(() => mockVoidedThenNext(birthRateOnly), fixtureDetail, readerSession);
		await openSection('Contract');

		await expect.element(testPage.getByText('No longer active')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Create a Draft Contract' })).toBeVisible();
	});

	it('withholds it with the reason when the Engagement kind has no rate', async () => {
		await setupWithContract(() => mockVoidedThenNext(noRates), fixtureDetail, ownerSession);
		await openSection('Contract');

		await expect
			.element(testPage.getByText('Your Practice has no birth rate yet, so you cannot create a Contract.'))
			.toBeVisible();
		expect(testPage.getByRole('button', { name: 'Create a Draft Contract' }).elements()).toHaveLength(0);
	});

	it('voids a signed Contract, starts the next Draft, and names the signed PDF as the earlier one', async () => {
		await setupWithContract(
			() => mockVoidedThenNext(birthRateOnly, {
					...fixtureContract,
					status: 'signed',
					hasSignedPdf: true,
					voidRequests: undefined
				}),
			fixtureDetail,
			ownerSession
		);
		await openSection('Contract');

		await testPage.getByRole('button', { name: 'Void this Contract' }).click();
		await testPage.getByRole('button', { name: 'Void this Contract' }).click();
		await expect.element(contractRegion().getByText('No longer active')).toBeVisible();

		await testPage.getByRole('button', { name: 'Create a Draft Contract' }).click();
		// A new Draft opens at its merge fields, as the first one does.
		await expect.element(testPage.getByRole('heading', { level: 3, name: 'Change the Draft Contract' })).toHaveFocus();
		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(contractRegion().getByText('Not sent yet')).toBeVisible();
		await expect.element(testPage.getByText(PREVIOUS_CONTRACT_PDF_NOTICE)).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Download signed Contract (PDF)' })).toBeVisible();
		expect(testPage.getByText('No longer active').elements()).toHaveLength(0);
		expect(apiFetchWithSession).toHaveBeenCalledWith(
			`/api/practices/${fixture.params.practiceId}/engagements/${fixture.params.engagementId}/contract`,
			expect.objectContaining({ method: 'POST' })
		);
		// The void and the new Draft are each on the ledger: it is read once
		// with the page, then again after each act.
		const activityCalls = apiFetchWithSession.mock.calls.filter(([path]) => String(path).includes('/activity'));
		expect(activityCalls).toHaveLength(3);
	});

	it('keeps the voided Contract and says why when the next one is refused', async () => {
		await setupWithContract(() => {
			mockVoidedThenNext(birthRateOnly);
			const voidedFirst = apiFetchWithSession.getMockImplementation()!;
			apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
				path.endsWith('/contract') && init?.method === 'POST'
					? Promise.resolve(jsonResponse('a Contract that is not voided already exists', 409))
					: voidedFirst(path, init)
			);
		}, fixtureDetail, ownerSession);
		await openSection('Contract');

		await testPage.getByRole('button', { name: 'Create a Draft Contract' }).click();

		await expect.element(testPage.getByText('a Contract that is not voided already exists')).toBeVisible();
		await expect.element(testPage.getByText('No longer active')).toBeVisible();
	});
});

/*
 * #2004: the Care Plan and the Birth Plan are facts first -- how far each
 * is answered and, for the Birth Plan, whether the Client has read it --
 * with one action that opens its questions, and the Birth Plan's own
 * address (#280) beside it, where printing and the PDF live. A save
 * returns to the facts with a status that takes focus.
 */
const planFields = [
	{ id: 'header', type: 'section_header' as const, label: 'Labor', order: 0 },
	{ id: 'music', type: 'short_text' as const, label: 'Music', order: 1 },
	{ id: 'lights', type: 'short_text' as const, label: 'Lighting', order: 2 }
];

function planOf(planType: string, overrides: Record<string, unknown> = {}) {
	return {
		engagementId: fixture.params.engagementId,
		planType,
		fields: planFields,
		answers: { music: 'Quiet' },
		...overrides
	};
}

// Each Plan answered from `plans`, a Plan type with no entry a 404 (not
// started); `onPut`, where given, answers the save.
async function setupPlans(
	plans: Partial<Record<'care_plan' | 'birth_plan', ReturnType<typeof planOf>>>,
	onPut?: (planType: string, body: { answers: Record<string, unknown> }) => Response,
	onPost?: (planType: string) => Response,
	detailOverride: Partial<Detail> = {},
	onPutAnswer?: (fieldId: string, body: { answer: unknown }) => Response
) {
	await testPage.viewport(3200, 900);
	const respond = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		const answerId = /\/plans\/care_plan\/answers\/([^/]+)$/.exec(path)?.[1];
		if (onPutAnswer && answerId && init?.method === 'PUT') {
			return Promise.resolve(onPutAnswer(decodeURIComponent(answerId), sentJson(init) as { answer: unknown }));
		}
		const planType = /\/plans\/(care_plan|birth_plan)$/.exec(path)?.[1] as 'care_plan' | 'birth_plan' | undefined;
		if (onPut && planType && init?.method === 'PUT') {
			return Promise.resolve(onPut(planType, sentJson(init) as { answers: Record<string, unknown> }));
		}
		if (onPost && planType && init?.method === 'POST') return Promise.resolve(onPost(planType));
		if (planType) {
			const plan = plans[planType];
			return Promise.resolve(plan ? jsonResponse(plan) : jsonResponse('not found', 404));
		}
		return respond(path);
	});
	await render(Page, {
		data: {
			...fixtureDetail,
			hasCarePlan: plans.care_plan !== undefined,
			hasBirthPlan: plans.birth_plan !== undefined,
			...detailOverride,
			session: sessionFor()
		}
	});
}

function planSection(heading: string) {
	return testPage.getByRole('region', { name: heading, exact: true });
}

describe('the Care Plan and Birth Plan sections (#2004)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('shows how far a Birth Plan is answered, and no editor until asked', async () => {
		await setupPlans({ birth_plan: planOf('birth_plan') });
		await openSection('Birth Plan');

		await expect.element(planSection('Birth Plan').getByText('1 of 2 questions answered')).toBeVisible();
		expect(testPage.getByLabelText('Music').elements()).toHaveLength(0);
		await expect.element(planSection('Birth Plan').getByRole('button', { name: 'Change the Birth Plan' })).toBeVisible();
	});

	// #3032: the Care Plan is a briefing: every question, answered or not,
	// and no whole-plan form.
	it('reads every question of the Care Plan, answered or not, with no editor open', async () => {
		await setupPlans({ care_plan: planOf('care_plan') });
		await openSection('Care Plan');

		const section = planSection('Care Plan');
		await expect.element(section.getByText(`Only Staff see this; ${fixtureDetail.clientName} never does.`)).toBeVisible();
		await expect.element(section.getByRole('heading', { level: 3, name: 'Labor' })).toBeVisible();
		await expect.element(section.getByText('Music', { exact: true })).toBeVisible();
		await expect.element(section.getByText('Quiet', { exact: true })).toBeVisible();
		await expect.element(section.getByText('Lighting', { exact: true })).toBeVisible();
		await expect.element(section.getByRole('button', { name: 'Change: Music' })).toBeVisible();
		await expect.element(section.getByRole('button', { name: 'Add' })).toBeVisible();
		expect(section.getByRole('textbox').elements()).toHaveLength(0);
		expect(section.getByRole('button', { name: 'Change the Care Plan' }).elements()).toHaveLength(0);
		expect(section.getByRole('button', { name: 'Show the whole Care Plan' }).elements()).toHaveLength(0);
	});

	it('saves one Care Plan answer on its own, puts it back, and says Saved. under it with focus', async () => {
		const saved: { fieldId: string; answer: unknown }[] = [];
		await setupPlans(
			{ care_plan: planOf('care_plan', { lastEdited: { at: '2026-10-24T15:00:00Z', by: 'Priya Raman' } }) },
			undefined,
			undefined,
			{},
			(fieldId, body) => {
				saved.push({ fieldId, answer: body.answer });
				return jsonResponse(
					planOf('care_plan', {
						answers: { music: 'Quiet', lights: body.answer },
						lastEdited: { at: '2026-12-01T15:00:00Z', by: 'Renata Alvarez' }
					})
				);
			}
		);
		await openSection('Care Plan');
		const section = planSection('Care Plan');

		await section.getByRole('button', { name: 'Add' }).click();
		await testPage.getByLabelText('Lighting').fill('Low');
		await testPage.getByRole('button', { name: 'Save' }).click();

		expect(saved).toEqual([{ fieldId: 'lights', answer: 'Low' }]);
		await expect.element(section.getByText('Low', { exact: true })).toBeVisible();
		await expect.element(section.getByText(/Last changed Dec 1, 2026 by Renata Alvarez/)).toBeVisible();
		await expect.element(section.getByRole('status')).toHaveTextContent('Saved.');
		await expect.element(section.getByRole('status')).toHaveFocus();
	});

	it('clears a Care Plan answer saved empty', async () => {
		const saved: unknown[] = [];
		await setupPlans({ care_plan: planOf('care_plan') }, undefined, undefined, {}, (_fieldId, body) => {
			saved.push(body.answer);
			return jsonResponse(planOf('care_plan', { answers: {} }));
		});
		await openSection('Care Plan');
		const section = planSection('Care Plan');

		await section.getByRole('button', { name: 'Change: Music' }).click();
		await testPage.getByLabelText('Music').fill('');
		await testPage.getByRole('button', { name: 'Save' }).click();

		// eslint-disable-next-line unicorn/no-null -- the BFF's wire shape for clearing an answer
		expect(saved).toEqual([null]);
		await expect.element(section.getByRole('button', { name: 'Add' }).first()).toBeVisible();
	});

	it('cancels a Care Plan answer on Escape, keeps the answer, and returns focus to its pencil', async () => {
		await setupPlans({ care_plan: planOf('care_plan') });
		await openSection('Care Plan');
		const section = planSection('Care Plan');

		await section.getByRole('button', { name: 'Change: Music' }).click();
		await expect.element(testPage.getByLabelText('Music')).toHaveFocus();
		await userEvent.keyboard('{Escape}');

		await expect.element(section.getByText('Quiet', { exact: true })).toBeVisible();
		await expect.element(section.getByRole('button', { name: 'Change: Music' })).toHaveFocus();
		expect(testPage.getByLabelText('Music').elements()).toHaveLength(0);
	});

	it('opens one Care Plan answer at a time', async () => {
		await setupPlans({ care_plan: planOf('care_plan') });
		await openSection('Care Plan');
		const section = planSection('Care Plan');

		await section.getByRole('button', { name: 'Change: Music' }).click();
		await section.getByRole('button', { name: 'Add' }).click();

		await expect.element(testPage.getByLabelText('Lighting')).toBeVisible();
		expect(testPage.getByLabelText('Music').elements()).toHaveLength(0);
	});

	it('keeps a Care Plan answer open beside the refusal when its save is refused, and drops it on Cancel', async () => {
		await setupPlans({ care_plan: planOf('care_plan') }, undefined, undefined, {}, () =>
			jsonResponse('answers do not match the plan', 400)
		);
		await openSection('Care Plan');
		const section = planSection('Care Plan');

		await section.getByRole('button', { name: 'Change: Music' }).click();
		await testPage.getByRole('button', { name: 'Save' }).click();

		await expect.element(testPage.getByText('answers do not match the plan').first()).toBeVisible();
		await expect.element(testPage.getByLabelText('Music')).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		expect(testPage.getByText('answers do not match the plan').elements()).toHaveLength(0);
	});

	// #3029: the whole Birth Plan, each part folded behind its name and how
	// many of its questions are answered.
	it('folds the Birth Plan into its parts, each opening to its answers and the questions left', async () => {
		await setupPlans({ birth_plan: planOf('birth_plan') });
		await openSection('Birth Plan');

		const section = planSection('Birth Plan');
		await expect.element(section.getByText('1 of 2 answered')).toBeVisible();
		await expect.element(section.getByText('Quiet', { exact: true })).not.toBeVisible();
		await section.getByText('Labor', { exact: true }).click();

		await expect.element(section.getByText('Music', { exact: true })).toBeVisible();
		await expect.element(section.getByText('Quiet', { exact: true })).toBeVisible();
		await expect.element(section.getByText('Not answered: Lighting')).toBeVisible();
		expect(section.getByRole('textbox').elements()).toHaveLength(0);
	});

	it("says by the Client's name whether the Birth Plan has been read", async () => {
		await setupPlans({
			birth_plan: planOf('birth_plan'),
			care_plan: planOf('care_plan')
		});
		await openSection('Birth Plan');

		await expect
			.element(planSection('Birth Plan').getByText(`${fixtureDetail.clientName} has not read it yet`))
			.toBeVisible();
		await openSection('Care Plan');
		expect(planSection('Care Plan').getByText(/has not read it yet/).elements()).toHaveLength(0);
	});

	it('says when the Client read the Birth Plan', async () => {
		await setupPlans({ birth_plan: planOf('birth_plan', { clientAcknowledgedAt: '2026-10-03T15:00:00Z' }) });
		await openSection('Birth Plan');

		await expect
			.element(planSection('Birth Plan').getByText(`${fixtureDetail.clientName} read it on Oct 3, 2026`))
			.toBeVisible();
	});

	it('links the Birth Plan to its own page, for printing it for the hospital (#280)', async () => {
		await setupPlans({ birth_plan: planOf('birth_plan') });
		await openSection('Birth Plan');

		await expect
			.element(testPage.getByRole('link', { name: 'Print or save as a PDF' }))
			.toHaveAttribute(
				'href',
				`/practices/${fixture.params.practiceId}/engagements/${fixture.params.engagementId}/birth-plan`
			);
		expect(testPage.getByRole('button', { name: 'Download Birth Plan (PDF)' }).elements()).toHaveLength(0);
	});

	// #2277, #2317: ADR-0015's create side, as the BFF answers it.
	const expected = { kind: 'birth' as const, birthOutcome: undefined, pregnancyEndedOn: undefined, offersBirthPlanToStart: true };

	it('offers to start the Birth Plan while the birth is still expected', async () => {
		await setupPlans({}, undefined, undefined, expected);
		await openSection('Birth Plan');

		await expect.element(planSection('Birth Plan').getByText('The Birth Plan is not started yet.')).toBeVisible();
		await expect.element(planSection('Birth Plan').getByRole('button', { name: 'Start the Birth Plan' })).toBeVisible();
	});

	it('offers no Birth Plan on postpartum care', async () => {
		await setupPlans({}, undefined, undefined, {
			...expected,
			kind: 'postpartum',
			offersBirthPlanToStart: false,
			offersBirthPlan: false
		});
		await openSection('Birth Plan');

		await expect.element(planSection('Birth Plan').getByText('No Birth Plan. This is postpartum care.')).toBeVisible();
		expect(planSection('Birth Plan').getByRole('button').elements()).toHaveLength(0);
		await openSection('Care Plan');
		await expect.element(planSection('Care Plan').getByRole('button', { name: 'Start the Care Plan' })).toBeVisible();
	});

	it.each([
		['a live birth', true],
		['a loss', false]
	])('offers no new Birth Plan once %s is recorded', async (_outcome, offersBirthPlan) => {
		await setupPlans({}, undefined, undefined, { offersBirthPlanToStart: false, offersBirthPlan });
		await openSection('Birth Plan');

		await expect
			.element(planSection('Birth Plan').getByText('No Birth Plan. The birth outcome is recorded.'))
			.toBeVisible();
		expect(planSection('Birth Plan').getByRole('button').elements()).toHaveLength(0);
	});

	it('shows a Birth Plan the Client is not shown, and says so, with no hospital print', async () => {
		await setupPlans({ birth_plan: planOf('birth_plan') }, undefined, undefined, {
			birthOutcome: 'loss',
			offersBirthPlanToStart: false,
			offersBirthPlan: false
		});
		await openSection('Birth Plan');

		await expect
			.element(planSection('Birth Plan').getByText(`Not shown to ${fixtureDetail.clientName}`))
			.toBeVisible();
		expect(planSection('Birth Plan').getByText(/has not read it yet/).elements()).toHaveLength(0);
		expect(testPage.getByRole('link', { name: 'Print or save as a PDF' }).elements()).toHaveLength(0);
		await expect.element(planSection('Birth Plan').getByText('1 of 2 answered')).toBeVisible();
	});

	it('says why a Start from a page opened before the outcome was recorded is refused', async () => {
		const refusal = "A Birth Plan can't be started now: the birth outcome is recorded.";
		await setupPlans(
			{},
			undefined,
			() => jsonResponse({ code: 'conflict', message: refusal }, 409),
			expected
		);
		await openSection('Birth Plan');

		await planSection('Birth Plan').getByRole('button', { name: 'Start the Birth Plan' }).click();

		await expect.element(planSection('Birth Plan').getByText(refusal)).toBeVisible();
	});

	it('says a Birth Plan is not started, and starts it at its questions', async () => {
		await setupPlans({}, undefined, (planType) => jsonResponse(planOf(planType, { answers: {} })), expected);
		await openSection('Birth Plan');

		await expect.element(planSection('Birth Plan').getByText('The Birth Plan is not started yet.')).toBeVisible();
		await planSection('Birth Plan').getByRole('button', { name: 'Start the Birth Plan' }).click();

		await expect.element(testPage.getByRole('heading', { level: 3, name: 'Change the Birth Plan' })).toHaveFocus();
		// #2106: the Plan's own groups sit one level under the form's heading.
		await expect.element(testPage.getByRole('heading', { level: 4, name: 'Labor' })).toBeVisible();
		await expect.element(testPage.getByLabelText('Music')).toHaveValue('');
	});

	// #3032: a new Care Plan lands on its briefing, every question showing Add.
	it('starts a Care Plan on its briefing, not on a form', async () => {
		await setupPlans({}, undefined, (planType) => jsonResponse(planOf(planType, { answers: {} })));
		await openSection('Care Plan');

		await expect.element(planSection('Care Plan').getByText('The Care Plan is not started yet.')).toBeVisible();
		await planSection('Care Plan').getByRole('button', { name: 'Start the Care Plan' }).click();

		await expect.element(planSection('Care Plan').getByText('Music', { exact: true })).toBeVisible();
		await expect.element(planSection('Care Plan').getByRole('button', { name: 'Add' }).first()).toBeVisible();
		expect(planSection('Care Plan').getByRole('textbox').elements()).toHaveLength(0);
		expect(testPage.getByRole('heading', { name: 'Change the Care Plan' }).elements()).toHaveLength(0);
	});

	it('refuses a failed start of the Care Plan beside its start button', async () => {
		await setupPlans({}, undefined, () => jsonResponse('the Practice has no Care Plan template', 404));
		await openSection('Care Plan');

		await planSection('Care Plan').getByRole('button', { name: 'Start the Care Plan' }).click();

		await expect.element(planSection('Care Plan').getByText('the Practice has no Care Plan template')).toBeVisible();
	});

	// #2133: a Plan started and left unsaved still says who started it.
	it('says who started a Plan, from the start itself, until its first save', async () => {
		const started = { at: '2026-10-26T15:00:00Z', by: 'Renata Alvarez' };
		await setupPlans({}, undefined, (planType) => jsonResponse(planOf(planType, { answers: {}, started })));
		await openSection('Care Plan');

		await planSection('Care Plan').getByRole('button', { name: 'Start the Care Plan' }).click();

		await expect.element(planSection('Care Plan').getByText(/Started Oct 26, 2026 by Renata Alvarez\./)).toBeVisible();
		expect(planSection('Care Plan').getByText(/Last changed/).elements()).toHaveLength(0);
	});

	it('names the last save, not the start, once a Plan is saved', async () => {
		await setupPlans({
			care_plan: planOf('care_plan', {
				started: { at: '2026-10-20T15:00:00Z', by: 'Renata Alvarez' },
				lastEdited: { at: '2026-10-24T15:00:00Z', by: 'Priya Raman' }
			})
		});
		await openSection('Care Plan');

		await expect.element(planSection('Care Plan').getByText(/Last changed Oct 24, 2026 by Priya Raman\./)).toBeVisible();
		expect(planSection('Care Plan').getByText(/Started/).elements()).toHaveLength(0);
	});

	it('saves what was typed, returns to the facts, and says so, focused', async () => {
		let saved: Record<string, unknown> = {};
		await setupPlans({ birth_plan: planOf('birth_plan', { clientAcknowledgedAt: '2026-10-03T15:00:00Z' }) }, (planType, body) => {
			saved = body.answers;
			return jsonResponse(planOf(planType, { answers: body.answers }));
		});
		await openSection('Birth Plan');

		await planSection('Birth Plan').getByRole('button', { name: 'Change the Birth Plan' }).click();
		await testPage.getByLabelText('Lighting').fill('Low');
		await testPage.getByRole('button', { name: 'Save Birth Plan' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Birth Plan saved.' })).toHaveFocus();
		expect(saved).toEqual({ music: 'Quiet', lights: 'Low' });
		await expect.element(planSection('Birth Plan').getByText('Complete', { exact: true })).toBeVisible();
		await expect.element(planSection('Birth Plan').getByText('2 of 2 answered')).toBeVisible();
		// The save's answer carries no acknowledgment: a Staff edit clears it.
		await expect
			.element(planSection('Birth Plan').getByText(`${fixtureDetail.clientName} has not read it yet`))
			.toBeVisible();
	});

	it('keeps the Birth Plan as it was on Cancel', async () => {
		await setupPlans({ birth_plan: planOf('birth_plan') });
		await openSection('Birth Plan');

		await planSection('Birth Plan').getByRole('button', { name: 'Change the Birth Plan' }).click();
		await testPage.getByLabelText('Lighting').fill('Low');
		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(planSection('Birth Plan').getByText('1 of 2 questions answered')).toBeVisible();
		// #2103: back on the opener, not on the page.
		await expect.element(planSection('Birth Plan').getByRole('button', { name: 'Change the Birth Plan' })).toHaveFocus();
		await planSection('Birth Plan').getByRole('button', { name: 'Change the Birth Plan' }).click();
		await expect.element(testPage.getByLabelText('Lighting')).toHaveValue('');
	});

	it('keeps the Birth Plan form open beside the refusal when a save is refused', async () => {
		await setupPlans({ birth_plan: planOf('birth_plan') }, () => jsonResponse('answers do not match the plan', 400));
		await openSection('Birth Plan');

		await planSection('Birth Plan').getByRole('button', { name: 'Change the Birth Plan' }).click();
		await testPage.getByRole('button', { name: 'Save Birth Plan' }).click();

		await expect.element(testPage.getByText('answers do not match the plan')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Save Birth Plan' })).toBeVisible();
	});
});

/*
 * #268/#274: choosing who a Visit is for is picking a person by name, at
 * create and at reassign alike, and the control is only ever drawn for a
 * reader whose role can actually complete it.
 *
 * The roster read is what decides that, so these tests drive it directly:
 * a 200 is an Owner or Admin, a 403 is the plain Doula the endpoint
 * refuses. The BFF refuses the write on its own either way -- see
 * api/internal/visit/assign_test.go, which asserts the refusal by role
 * with no screen involved at all.
 */
describe('choosing who a Visit is for (#268, #274)', () => {
	beforeEach(atVisits);
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('offers the Practice\'s Doulas by name when adding a Visit', async () => {
		await setupWithRoster();
		await openAddVisit();

		const picker = visitPicker();
		await expect.element(picker).toBeVisible();
		// The option is asserted by its presence in the picker's own option
		// list, not with `toBeVisible`: an <option> inside a closed <select>
		// is not visible in the sense the matcher means, and this repo's
		// `toBeVisible`-over-`toBeInTheDocument` rule is about a positive
		// case that *can* be seen. What matters here is that her name is a
		// choice the picker offers.
		expect(
			picker.getByRole('option', { name: 'Kanyakumari Balasubramanian' }).elements()
		).toHaveLength(1);
	});

	// The bookkeeper holds the Admin role and no Doula role, so she can
	// never be named on a Visit -- offering her would be offering a choice
	// the BFF refuses.
	it('leaves a Staff member who holds no Doula role out of the picker', async () => {
		await setupWithRoster();
		await openAddVisit();

		await expect.element(visitPicker()).toBeVisible();
		expect(
			testPage.getByRole('option', { name: 'Winifred Abernathy-Castellano' }).elements()
		).toHaveLength(0);
	});

	it('offers a select, not a free-text staff id, for reassigning a Visit', async () => {
		await setupWithRoster();
		await reassignVisit(0);

		const picker = reassignPicker();
		await expect.element(picker).toBeVisible();
		expect(picker.element().tagName).toBe('SELECT');
	});

	// #2231: Change is when and notes; who takes it is Reassign's question.
	it('asks who takes a Visit only behind its Reassign, never on its Change', async () => {
		await setupWithRoster();
		await changeVisit(0);

		await expect.element(testPage.getByLabelText('Notes', { exact: true })).toBeVisible();
		expect(reassignPicker().elements()).toHaveLength(0);
		expect(visitPicker().elements()).toHaveLength(0);
	});

	// Reassign has a Cancel like every form (#3030), and one Visit form is
	// open at a time.
	it('opens one Visit form at a time, and Cancel on a Reassign returns focus to its Button', async () => {
		await setupWithRoster();
		await reassignVisit(0);
		await expect.element(testPage.getByRole('heading', { name: 'Reassign the Visit' })).toHaveFocus();

		await changeVisit(0);
		expect(reassignPicker().elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('heading', { name: 'Change the Visit' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Reassign the Visit' }).elements()).toHaveLength(0);

		await reassignVisit(1);
		await expect.element(testPage.getByRole('heading', { name: 'Reassign the Visit' })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Save changes' }).elements()).toHaveLength(0);
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(testPage.getByRole('button', { name: 'Reassign the Visit', exact: true })).not.toBeInTheDocument();
		await expect.poll(() => document.activeElement?.textContent).toContain('Reassign');
	});

	it('refuses a reassign with nobody chosen, without calling the API', async () => {
		await setupWithRoster();
		await reassignVisit(0);
		await expect.element(reassignPicker()).toHaveValue('');
		apiFetchWithSession.mockClear();

		await testPage.getByRole('button', { name: 'Reassign the Visit', exact: true }).click();

		expect(apiFetchWithSession).not.toHaveBeenCalled();
		await expect.element(testPage.getByText('Select who takes this Visit instead').first()).toBeVisible();
	});

	it('says why a reassign was refused, and keeps the form open', async () => {
		await setupWithRoster();
		const respond = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
			init?.method === 'PATCH' ? Promise.resolve(jsonResponse('reassign is down', 500)) : respond(path, init)
		);
		await reassignVisit(0);
		await reassignPicker().selectOptions('Jordan Reyes');
		await testPage.getByRole('button', { name: 'Reassign the Visit', exact: true }).click();

		await expect.element(testPage.getByText('reassign is down').first()).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Reassign the Visit', exact: true })).toBeVisible();
	});

	// The defect this replaces: no screen in the product prints a staff
	// id, so a field asking for one could not be filled in.
	it('offers no staff-id text field anywhere on the page', async () => {
		await setupWithRoster();
		await openAddVisit();

		await expect.element(visitPicker()).toBeVisible();
		expect(testPage.getByLabelText(/staff id/i).elements()).toHaveLength(0);
	});

	// #274's own criterion: absent, not broken and not erroring. A plain
	// Doula may not read the roster (ADR-0008), so she is offered no
	// assign control at all -- and still logs her own Visit, which needs
	// no roster.
	it('leaves both pickers out for a reader the roster read refuses, and still lets her log her own Visit', async () => {
		await setupWithRoster(jsonResponse('not permitted to read this', 403), ['doula']);

		await openAddVisit();
		await expect.element(testPage.getByRole('button', { name: 'Add Visit' })).toBeVisible();
		expect(visitPicker().elements()).toHaveLength(0);
		await changeVisit(0);
		await expect.element(testPage.getByLabelText('Notes', { exact: true })).toBeVisible();
		expect(visitPicker().elements()).toHaveLength(0);
		expect(testPage.getByRole('button', { name: 'Reassign' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('alert').elements()).toHaveLength(0);
	});

	// The other side of that criterion. "Absent, not erroring" is the
	// answer to a *refusal*; a roster read that fell over is an outage, and
	// answering it with the same silence hands an Owner a screen whose
	// Add-a-Visit form and both pickers have vanished with no reason given.
	// She is told, and the pickers still stay out because there is nobody
	// to put in them.
	it('says so when the roster read fails, rather than hiding the pickers silently', async () => {
		await setupWithRoster(jsonResponse('the roster is unavailable', 500), ['owner']);

		await expect.element(testPage.getByRole('alert').first()).toBeVisible();
		await expect.element(testPage.getByText('the roster is unavailable')).toBeVisible();
		expect(visitPicker().elements()).toHaveLength(0);
	});

	// An Owner or Admin who is not a Doula has no self to log, so the
	// picker is the only way in for her -- and it is there.
	it('offers the picker to an Admin who holds no Doula role', async () => {
		await setupWithRoster(undefined, ['admin']);
		await openAddVisit();

		await expect.element(visitPicker()).toBeVisible();
	});

	/*
	 * #909's three-way split, and the reassign picker's own rule. The
	 * fixture roster's first entry -- staff-1, Anne-Marie
	 * Ochieng-Whitfield -- is the only one holding both Owner and Doula,
	 * so she is the Doula-Owner this ticket is about.
	 */
	describe('a Doula who owns her Practice, logging her own Visit (#909)', () => {
		it('opens the picker on the caller, marked as the signed-in person and first in the list', async () => {
			await setupWithRoster();
			await openAddVisit();

			const picker = visitPicker();
			await expect.element(picker).toHaveValue('staff-1');
			// First non-placeholder option, so a standing answer is visible
			// as an answer rather than as an arbitrary top of the list.
			const options = [...picker.element().querySelectorAll('option')].map((o) => o.textContent);
			expect(options[1]).toBe('Anne-Marie Ochieng-Whitfield (you)');
		});

		it('logs the Visit for the caller without her touching the picker', async () => {
			await setupWithRoster();
			await openAddVisit();
			await expect.element(visitPicker()).toHaveValue('staff-1');
			await testPage.getByRole('button', { name: 'Add Visit' }).click();

			expect(apiFetchWithSession).toHaveBeenCalledWith(
				'/api/practices/practice-1/engagements/engagement-1/visits',
				expect.objectContaining({
					body: JSON.stringify({ scheduledAt: undefined, staffId: 'staff-1' })
				})
			);
			// Her own Visit is hers, however the request named her (#1999).
			await expect.element(testPage.getByText('Your Visit is added.')).toBeVisible();
		});

		// The other two thirds of the split. An Admin who is not on the
		// Doula roster has no self to fall back on, so she is asked, and
		// nothing is chosen for her.
		it('opens on the placeholder for an Admin who holds no Doula role', async () => {
			await setupWithRoster(undefined, ['admin'], 'staff-bookkeeper');
			await openAddVisit();

			await expect.element(visitPicker()).toHaveValue('');
		});

		// #1228: the placeholder above is empty, not pre-selected, so this
		// picker carried no browser refusal to lose in the first place --
		// only the required Selects in this file did. Refused here rather
		// than sent as an empty staffId for the BFF to 400 on.
		it('refuses an Add a Visit submit left on the placeholder, without calling the API', async () => {
			await setupWithRoster(undefined, ['admin'], 'staff-bookkeeper');
			await openAddVisit();
			await expect.element(visitPicker()).toHaveValue('');
			apiFetchWithSession.mockClear();

			await testPage.getByRole('button', { name: 'Add Visit' }).click();

			expect(apiFetchWithSession).not.toHaveBeenCalled();
			await expect.element(testPage.getByText('Select who this Visit is for').first()).toBeVisible();
		});

		// #3128: a question with one answer is not a question.
		it('does not ask a Doula-Owner who is the Practice\'s only Doula, and logs the Visit as hers', async () => {
			await setupWithRoster(aloneOnTheRoster());
			await openAddVisit();
			expect(visitPicker().elements()).toHaveLength(0);
			await testPage.getByRole('button', { name: 'Add Visit' }).click();

			expect(apiFetchWithSession).toHaveBeenCalledWith(
				'/api/practices/practice-1/engagements/engagement-1/visits',
				expect.objectContaining({ body: JSON.stringify({ scheduledAt: undefined, staffId: 'staff-1' }) })
			);
			await expect.element(testPage.getByText('Your Visit is added.')).toBeVisible();
		});

		it('does not ask an Admin who holds no Doula role when the Practice has one Doula, and names that Doula', async () => {
			await setupWithRoster(
				jsonResponse({
					items: [{ staffId: 'staff-2', name: 'Priya Raman', employmentType: 'employee', nameable: true }]
				}),
				['admin'],
				'staff-bookkeeper'
			);
			await openAddVisit();
			expect(visitPicker().elements()).toHaveLength(0);
			await testPage.getByRole('button', { name: 'Add Visit' }).click();

			expect(apiFetchWithSession).toHaveBeenCalledWith(
				'/api/practices/practice-1/engagements/engagement-1/visits',
				expect.objectContaining({ body: JSON.stringify({ scheduledAt: undefined, staffId: 'staff-2' }) })
			);
		});

		it('still asks when the one Doula cannot be named on this Engagement, so the refusal has a field beside it', async () => {
			await setupWithRoster(
				jsonResponse({
					items: [
						{
							staffId: 'staff-3',
							name: 'Lena Vasquez',
							employmentType: 'contractor',
							nameable: false,
							reason: CONTRACTOR_WITHOUT_ACCEPTED_OFFER
						}
					]
				}),
				['admin'],
				'staff-bookkeeper'
			);
			await openAddVisit();

			await expect.element(visitPicker()).toBeVisible();
		});

		// And a plain Doula is never asked at all -- the roster read
		// refuses her, and an absent assignee already means her.
		it('asks a plain Doula nothing, and still lets her log her own Visit', async () => {
			await setupWithRoster(jsonResponse('not permitted to read this', 403), ['doula'], 'staff-2');

			await openAddVisit();
			await expect.element(testPage.getByRole('button', { name: 'Add Visit' })).toBeVisible();
			expect(visitPicker().elements()).toHaveLength(0);
		});

		// The standing answer is a default, not a lock: the same Owner also
		// books her colleagues' Visits, and naming one has to stick.
		it('keeps the colleague she names, rather than reverting to her own name', async () => {
			await setupWithRoster();
			await openAddVisit();
			const picker = visitPicker();
			await expect.element(picker).toHaveValue('staff-1');

			await picker.selectOptions('Jordan Reyes');

			await expect.element(picker).toHaveValue('staff-2');
		});

		// visit-1 is assigned to staff-1, visit-2 to staff-2 -- offering
		// either her own Visit back to her is a move that did not happen.
		it("leaves a Visit's current assignee out of its own reassign picker", async () => {
			await setupWithRoster();
			const picker = reassignPicker();

			// #2231: it opens on nobody chosen.
			await reassignVisit(0);
			await expect.element(picker).toHaveValue('');
			expect(
				picker.getByRole('option', { name: 'Anne-Marie Ochieng-Whitfield (you)' }).elements()
			).toHaveLength(0);
			// She is still offered on a Visit that is not already hers.
			await reassignVisit(1);
			await expect
				.poll(() => picker.getByRole('option', { name: 'Anne-Marie Ochieng-Whitfield (you)' }).elements())
				.toHaveLength(1);
			expect(picker.getByRole('option', { name: 'Jordan Reyes', exact: true }).elements()).toHaveLength(0);
		});

		// ADR-0024's floor, on the real route rather than on a style-guide
		// demo: the fixture roster is fourteen Doulas with long real-world
		// names, and the marked option is the longest of the lot.
		it('never scrolls the document sideways at 320px with a fourteen-name roster', async () => {
			await setupWithRoster();
			await testPage.viewport(320, 800);
				await openAddVisit();

			await expect.element(visitPicker()).toBeVisible();
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
		});

		// A Practice whose only Doula is the person already holding the
		// Visit: an empty picker is the defect, so that row offers no
		// Reassign at all (#2231).
		it('offers no Reassign on a Visit nobody else can take', async () => {
			const soleDoula = {
				items: [
					{
						staffId: 'staff-1',
						name: 'Anne-Marie Ochieng-Whitfield',
						employmentType: 'employee',
						nameable: true
					}
				]
			};
			await setupWithRoster(jsonResponse(soleDoula));

			// visit-2 is Jordan Reyes's and visit-3 Bo Ng's, and neither is on
			// this roster, so only their entries offer the sole Doula.
			await expect.poll(() => visitsLog().getByRole('button', { name: /^Reassign/ }).elements()).toHaveLength(2);
			await reassignVisit(0);
			await expect.element(testPage.getByRole('heading', { name: 'Reassign the Visit' })).toBeVisible();		});
	});

	// A reader who can neither pick a colleague nor log her own Visit is
	// offered no create control at all, rather than a button that 403s.
	it('offers no add control at all to a reader who can do neither', async () => {
		await setupWithRoster(jsonResponse('not permitted to read this', 403), ['admin']);

		await expect.element(testPage.getByRole('heading', { name: 'Visits' })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Add a Visit' }).elements()).toHaveLength(0);
	});

	it('sends the chosen colleague on the create request', async () => {
		await setupWithRoster();
		await openAddVisit();
		await visitPicker().selectOptions('Jordan Reyes');
		await testPage.getByRole('button', { name: 'Add Visit' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/engagement-1/visits',
			expect.objectContaining({
				method: 'POST',
				body: JSON.stringify({ scheduledAt: undefined, staffId: 'staff-2' })
			})
		);
	});

	it('sends the chosen colleague on the reassign request, and says whose the Visit is now', async () => {
		await setupWithRoster();
		await reassignVisit(0);
		await reassignPicker().selectOptions('Jordan Reyes');
		await testPage.getByRole('button', { name: 'Reassign the Visit', exact: true }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/engagement-1/visits/visit-1',
			expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ staffId: 'staff-2' }) })
		);
		// From whom to whom, for which Visit (the #2231 persona consults).
		await expect
			.element(testPage.getByText(/The Visit on .+ is Jordan Reyes's now, not Anne-Marie Ochieng-Whitfield's\./))
			.toHaveFocus();
		await expect.element(testPage.getByRole('button', { name: 'Reassign the Visit', exact: true })).not.toBeInTheDocument();
	});

	// #2436: who the BFF emailed about the move, never that anyone knows.
	it('says who was emailed about the move', async () => {
		await setupWithRoster();
		const respond = apiFetchWithSession.getMockImplementation()!;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
			init?.method === 'PATCH' && path.endsWith('/visits/visit-1')
				? Promise.resolve(jsonResponse({ visitId: 'visit-1', staffId: 'staff-2', notifiedStaffIds: ['staff-2', 'staff-1'] }))
				: respond(path, init)
		);
		await reassignVisit(0);
		await reassignPicker().selectOptions('Jordan Reyes');
		await testPage.getByRole('button', { name: 'Reassign the Visit', exact: true }).click();

		await expect
			.element(
				testPage.getByText(
					/is Jordan Reyes's now, not Anne-Marie Ochieng-Whitfield's\. We emailed Jordan Reyes and Anne-Marie Ochieng-Whitfield to say so\.$/
				)
			)
			.toBeVisible();
	});

	it('names a Visit that is not yet scheduled as such once it is reassigned', async () => {
		await setupWithRoster();
		await reassignVisit(1);
		await reassignPicker().selectOptions('Kanyakumari Balasubramanian');
		await testPage.getByRole('button', { name: 'Reassign the Visit', exact: true }).click();

		await expect
			.element(
				testPage.getByText("The Visit that is not yet scheduled is Kanyakumari Balasubramanian's now, not Jordan Reyes's.")
			)
			.toBeVisible();
	});
});

// #2004: the Offers form opens only when asked, from its one opener.
async function openOfferForm() {
	await testPage.getByRole('button', { name: 'Offer this work' }).click();
}

// #1432: the Offers form reads the same roster the Visit pickers do, and
// "nobody is there" and "we could not find out" are two facts. A failed
// read must not be told to an Owner as a Practice with no Doula on it.
describe('what the Offers form says when the roster holds nobody (#1432)', () => {
	it('does not tell an Owner that there is no one to offer the work to when the roster read fails', async () => {
		await setupWithRoster(jsonResponse('the roster is unavailable', 500), ['owner']);
		await openSection('Offers');
		await openOfferForm();

		await expect.element(testPage.getByText(/^We could not load who is at this Practice/)).toBeVisible();
		expect(testPage.getByText(/^There is no one at this Practice to offer this work to/).elements()).toHaveLength(0);
	});

	it('says that there is no one to offer the work to when the roster holds nobody, and asks for an email address', async () => {
		await setupWithRoster(jsonResponse({ items: [] }), ['owner']);
		await openSection('Offers');
		await openOfferForm();

		await expect.element(testPage.getByText(/^There is no one at this Practice to offer this work to/)).toBeVisible();
		expect(testPage.getByRole('group', { name: 'Offer this work to' }).elements()).toHaveLength(0);
		await expect.element(testPage.getByLabelText('Email address')).toBeVisible();
	});
});

// #1598: nobody offers herself work. The Offers form reads the roster the
// Visit pickers read, minus the person at the screen; the pickers keep her.
describe('the Offers form does not list the person at the screen (#1598)', () => {
	it('leaves the reader out of the Doula pick, and keeps her in the Visit picker', async () => {
		// The fixture's reader is `staff-1`, the roster's first Doula.
		await setupWithRoster();
		await openSection('Offers');
		await openOfferForm();
		// *Offer this work to* opens with nothing chosen (#1914).
		await testPage.getByLabelText('Someone already at this Practice').click();

		// #2569: the fixture's roster passes DOULA_RADIOS_MAX, so a select.
		const doulaPick = testPage.getByLabelText('Doula', { exact: true });
		expect(doulaPick.getByRole('option', { name: 'Priyanka Venkataraman-Solberg' }).elements()).toHaveLength(1);
		expect(doulaPick.getByRole('option', { name: 'Anne-Marie Ochieng-Whitfield' }).elements()).toHaveLength(0);
		// #2230: nor a Doula already on it (`staff-2` is, in the fixture).
		expect(doulaPick.getByRole('option', { name: 'Jordan Reyes' }).elements()).toHaveLength(0);

		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await openSection('Visits');
		await openAddVisit();
		const picker = visitPicker();
		expect(picker.getByRole('option', { name: 'Anne-Marie Ochieng-Whitfield (you)' }).elements()).toHaveLength(1);
	});

	it('says there is no one to offer the work to when the reader is the only Doula at the Practice', async () => {
		await setupWithRoster(
			jsonResponse({
				items: [{ staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', employmentType: 'employee', nameable: true }]
			})
		);
		await openSection('Offers');
		await openOfferForm();

		await expect.element(testPage.getByText(/^There is no one at this Practice to offer this work to/)).toBeVisible();
		expect(testPage.getByRole('group', { name: 'Offer this work to' }).elements()).toHaveLength(0);
		await expect.element(testPage.getByLabelText('Email address')).toBeVisible();
		// The same roster still gives her own Visit its standing answer.
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await openSection('Visits');
		await openAddVisit();
		expect(visitPicker().elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('button', { name: 'Add Visit' })).toBeVisible();
	});

	it('still says the roster could not be read, and not that nobody is there, when the read fails', async () => {
		await setupWithRoster(jsonResponse('the roster is unavailable', 500));
		await openSection('Offers');
		await openOfferForm();

		await expect.element(testPage.getByText(/^We could not load who is at this Practice/)).toBeVisible();
		expect(testPage.getByText(/^There is no one at this Practice to offer this work to/).elements()).toHaveLength(0);
	});
});

const outOfDate = () => testPage.getByText('The Offers may be out of date. They could not be refreshed.');

describe('an Offer written before the list fails to load', () => {
	const open = {
		offerId: 'offer-1',
		engagementId: 'engagement-1',
		state: 'offered',
		targetName: 'Bo Ng',
		offeredAt: '2026-12-01T12:00:00Z',
		expiresAt: '2030-01-01T12:00:00Z',
		clientFirstInitial: 'S',
		clientArea: 'Brighton',
		dueDate: '2027-03-01'
	};

	async function setupOffers() {
		await testPage.viewport(3200, 900);
		const respond = toApiResponder(fixture);
		const reads = { isFailing: false };
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (init?.method === 'POST' && path.includes('/offers')) {
				reads.isFailing = true;
				return Promise.resolve(jsonResponse(open, 201));
			}
			if (path.endsWith('/offers')) {
				return reads.isFailing
					? Promise.resolve(jsonResponse('Offers are down', 500))
					: Promise.resolve(jsonResponse({ items: [open] }));
			}
			return respond(path);
		});
		await render(Page, { data: { ...fixtureDetail, session: sessionFor(['owner']) } });
		await openSection('Offers');
		return reads;
	}

	it('says a send succeeded, says the list is out of date, and reads again on request', async () => {
		const reads = await setupOffers();
		await openOfferForm();
		await testPage.getByLabelText('Someone new, by email').click();
		await testPage.getByLabelText('Email address').fill('new@example.com');
		await testPage.getByLabelText('Fee (USD)').fill('500');
		await testPage.getByLabelText("Client's first initial").fill('S');
		await testPage.getByLabelText('General area').fill('Brighton');
		await testPage.getByLabelText('Due date', { exact: true }).fill('2027-03-01');
		await testPage.getByRole('button', { name: 'Send Offer' }).click();

		await expect.element(testPage.getByText('Offer sent to new@example.com.')).toBeVisible();
		await expect.element(outOfDate()).toBeVisible();

		reads.isFailing = false;
		await testPage.getByRole('button', { name: 'Try again' }).click();
		await expect.poll(() => outOfDate().elements()).toHaveLength(0);
	});

	it('says a withdrawal succeeded and says the list is out of date', async () => {
		await setupOffers();
		await testPage.getByRole('button', { name: 'Withdraw', exact: true }).click();
		await testPage.getByRole('button', { name: 'Withdraw the Offer' }).click();

		await expect.element(testPage.getByText('Offer to Bo Ng withdrawn.')).toBeVisible();
		await expect.element(outOfDate()).toBeVisible();
		expect(testPage.getByText('We could not withdraw the Offer.').elements()).toHaveLength(0);
	});
});

// #1598: who is on the Engagement, and the one press that puts a Doula
// on it. The BFF decides who is offered the control
// (Detail.canAttachSelf); this page draws what it is told. An employee
// Doula is offered it, and so is a Doula who holds Owner or Admin
// whatever her Employment type is (#1625).
const attachSelfPath = '/api/practices/practice-1/engagements/engagement-1/attachments/me';
const putMeOnIt = () => testPage.getByRole('button', { name: 'Add me' });

async function setupWhoIsOn(detail: Detail, attachResponse?: () => Response) {
	await testPage.viewport(3200, 900);
	apiFetchWithSession.mockImplementation((path: string) =>
		Promise.resolve(
			attachResponse && path.endsWith('/attachments/me') ? attachResponse() : jsonResponse('not available', 403)
		)
	);
	await render(Page, {
		data: { ...detail, session: sessionFor(['owner', 'doula']) }
	});
}

describe('who is on the Engagement, and putting yourself on it (#1598)', () => {
	const nobodyOnIt: Detail = { ...fixtureDetail, doulas: [], canAttachSelf: true };

	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('names each Doula on the Engagement in the summary, and offers no control to a reader the BFF does not offer it to', async () => {
		await setupWhoIsOn(fixtureDetail);

				await expect
			.element(statusLine().getByText('Bo Ng', { exact: true }))
			.toBeVisible();
		expect(putMeOnIt().elements()).toHaveLength(0);
	});

	it('says "No Doula" and offers the control where the BFF says the press would be accepted', async () => {
		await setupWhoIsOn(nobodyOnIt);

		await expect.element(statusLine().getByText('No Doula', { exact: true })).toBeVisible();
		await openChange('Doula');
		await expect.element(putMeOnIt()).toBeVisible();
	});

	// #1625: the fixture's own reader, an Owner who is a contractor Doula.
	// The BFF offers her the control, and the page holds no rule of its
	// own that takes it away for her Employment type.
	it('offers the control to an Owner who is a contractor Doula, where the BFF says the press would be accepted', async () => {
		await testPage.viewport(3200, 900);
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse('not available', 403)));
		expect(session).toMatchObject({ roles: ['owner', 'doula'], isContractor: true });
		await render(Page, { data: { ...nobodyOnIt, session } });

		await expect.element(statusLine().getByText('No Doula', { exact: true })).toBeVisible();
		await openChange('Doula');
		await expect.element(putMeOnIt()).toBeVisible();
	});

	// A contractor Doula who holds neither Owner nor Admin, and an Owner or
	// an Admin who holds no Doula role, read `canAttachSelf: false` from
	// the BFF. The control is drawn off
	// that one field, so nobody is on it and there is still no button.
	it('offers no control with nobody on the Engagement, where the BFF says the reader may not attach herself', async () => {
		await setupWhoIsOn({ ...nobodyOnIt, canAttachSelf: false });

		await expect.element(statusLine().getByText('No Doula', { exact: true })).toBeVisible();
		expect(putMeOnIt().elements()).toHaveLength(0);
		expect(changeButton('Doula')).toBeUndefined();
	});

	it('puts the reader on the Engagement with one press, names her, says so, and takes the control away', async () => {
		await setupWhoIsOn(nobodyOnIt, () =>
			jsonResponse({
				engagementId: 'engagement-1',
				doulas: [{ staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', openVisits: 0 }],
				canAttachSelf: false
			})
		);
		await openChange('Doula');
		await expect.element(putMeOnIt()).toBeVisible();
		apiFetchWithSession.mockClear();

		await putMeOnIt().click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(attachSelfPath, { method: 'PUT' });
		// The result takes focus: the button she pressed is gone.
		await expect.element(testPage.getByText('You are on this work.')).toHaveFocus();
		expect(testPage.getByText('No Doula', { exact: true }).elements()).toHaveLength(0);
		expect(putMeOnIt().elements()).toHaveLength(0);
		// The ledger has a new entry and the birth can now have an On-call
		// window, so both sections are read again.
		await vi.waitFor(() => {
			expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/engagements/engagement-1/on-call');
			expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/activity?engagement=engagement-1');
		});
	});

	it('shows the refusal and keeps the control when the BFF refuses the press', async () => {
		await setupWhoIsOn(nobodyOnIt, () => jsonResponse('This work has completed, so nobody can be put on it.', 409));
		await openChange('Doula');
		await putMeOnIt().click();

		await expect.element(testPage.getByText('This work has completed, so nobody can be put on it.')).toBeVisible();
		await expect.element(putMeOnIt()).toBeVisible();
		await expect.element(statusLine().getByText('No Doula', { exact: true })).toBeVisible();
	});

	// A Visit that names an employee grants her an Attachment, so the
	// Engagement is read again after the write: the reader who logs her own
	// Visit is on the Engagement, and the control goes.
	it('reads who is on the Engagement again after a Visit is added', async () => {
		await testPage.viewport(3200, 900);
		const respond = toApiResponder(fixture);
		let isVisitAdded = false;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (path.endsWith('/visits') && init?.method === 'POST') {
				isVisitAdded = true;
				return Promise.resolve(jsonResponse({ visitId: 'visit-3' }, 201));
			}
			// The reader is the only Doula she could put on, so the Change
			// holds the one press (#2230 asks a question only where somebody
			// else could be chosen).
			if (path.endsWith('/visit-assignees')) {
				return Promise.resolve(
					jsonResponse({
						items: [{ staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', employmentType: 'employee', nameable: true }]
					})
				);
			}
			if (/\/engagements\/engagement-1$/.test(path)) {
				return Promise.resolve(
					jsonResponse(
						isVisitAdded
							? {
									...nobodyOnIt,
									doulas: [{ staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', openVisits: 0 }],
									canAttachSelf: false
								}
							: nobodyOnIt
					)
				);
			}
			return respond(path);
		});
		await render(Page, {
			data: { ...nobodyOnIt, session: sessionFor(['owner', 'doula']) }
		});
		await openChange('Doula');
		await expect.element(putMeOnIt()).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await openSection('Visits');
		await openAddVisit();
		expect(visitPicker().elements()).toHaveLength(0);

		await testPage.getByRole('button', { name: 'Add Visit' }).click();

		await expect.element(putMeOnIt()).not.toBeInTheDocument();
		expect(testPage.getByText('No Doula', { exact: true }).elements()).toHaveLength(0);
	});
});

// #2230: an Owner or an Admin puts an employee Doula on the Engagement
// from the Doula row's Change, one question and a save. GLOSSARY.md's
// Attachment entry: "An Admin may attach an employee directly". A
// contractor who holds neither role is not offered: she goes on by an
// Offer. Who is offered comes from the BFF's visit-assignees read, the
// rule its own write reads.
const whoIsTheDoula = () => testPage.getByRole('group', { name: 'Who is the Doula?' });
const saveTheDoula = () => testPage.getByRole('button', { name: 'Save the Doula' });

const roster: VisitAssignee[] = [
	{ staffId: 'staff-1', name: 'Renata Alvarez', employmentType: 'employee', nameable: true },
	{ staffId: 'staff-2', name: 'Priya Raman', employmentType: 'employee', nameable: true },
	{
		staffId: 'staff-3',
		name: 'Lena Vasquez',
		employmentType: 'contractor',
		nameable: false,
		reason: CONTRACTOR_WITHOUT_ACCEPTED_OFFER
	}
];

const priyaIsOn = () =>
	jsonResponse({ engagementId: 'engagement-1', doulas: [{ staffId: 'staff-2', name: 'Priya Raman', openVisits: 0 }], canAttachSelf: true });

async function setupPutOn(
	detail: Detail,
	roles: string[],
	{ attachResponse = priyaIsOn, assignees = roster }: { attachResponse?: () => Response; assignees?: VisitAssignee[] } = {}
) {
	await testPage.viewport(3200, 900);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (path.endsWith('/visit-assignees')) return Promise.resolve(jsonResponse({ items: assignees }));
		if (init?.method === 'PUT' && /\/attachments\/[^/]+$/.test(path)) return Promise.resolve(attachResponse());
		return Promise.resolve(jsonResponse('not available', 403));
	});
	await render(Page, { data: { ...detail, session: sessionFor(roles, 'staff-1') } });
}

describe('putting a Doula on the Engagement (#2230)', () => {
	const nobodyOnIt: Detail = { ...fixtureDetail, doulas: [], canAttachSelf: true };

	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('asks who the Doula is, with the reader first and no contractor, and says how a contractor goes on', async () => {
		await setupPutOn(nobodyOnIt, ['owner', 'admin', 'doula']);
		await openChange('Doula');

		await expect.element(whoIsTheDoula()).toBeVisible();
		await expect.element(testPage.getByRole('radio', { name: 'Renata Alvarez (you)' })).toBeVisible();
		await expect.element(testPage.getByRole('radio', { name: 'Priya Raman' })).not.toBeChecked();
		expect(testPage.getByRole('radio', { name: /Lena Vasquez/ }).elements()).toHaveLength(0);
		await expect
			.element(testPage.getByText('A contractor is not listed: a contractor takes on work by accepting an Offer.'))
			.toBeVisible();
		expect(putMeOnIt().elements()).toHaveLength(0);
	});

	it.each([
		['an Owner who is a Doula', ['owner', 'doula']],
		['an Admin', ['admin']]
	])('offers %s no way to put a Doula on an erased Client\'s Engagement, nobody on it or somebody', async (_name, roles) => {
		const erased = { ...nobodyOnIt, clientStanding: 'erased', canAttachSelf: false, canAddDoulas: false } as const;
		await setupPutOn(erased, roles);

		expect(putMeOnIt().elements()).toHaveLength(0);
		expect(changeButton('Doula')).toBeUndefined();
		expect(testPage.getByRole('button', { name: 'Add a Doula' }).elements()).toHaveLength(0);
	});

	it('offers the question to an Admin who holds no Doula role, without "(you)"', async () => {
		await setupPutOn({ ...nobodyOnIt, canAttachSelf: false }, ['admin'], { assignees: roster.slice(1) });
		await openChange('Doula');

		await expect.element(testPage.getByRole('radio', { name: 'Priya Raman' })).toBeVisible();
		expect(testPage.getByRole('radio', { name: /\(you\)/ }).elements()).toHaveLength(0);
	});

	it('leaves out a Doula who is already on it', async () => {
		const jo: VisitAssignee = { staffId: 'staff-4', name: 'Jo Mercer', employmentType: 'employee', nameable: true };
		await setupPutOn({ ...nobodyOnIt, doulas: [{ staffId: 'staff-2', name: 'Priya Raman', openVisits: 0 }] }, ['owner', 'doula'], {
			assignees: [...roster, jo]
		});
		await openChange('Doula');

		await expect.element(testPage.getByRole('radio', { name: 'Jo Mercer' })).toBeVisible();
		expect(testPage.getByRole('radio', { name: 'Priya Raman' }).elements()).toHaveLength(0);
	});

	// #2569: saving keeps who is on and adds the one chosen, so the question
	// names who stays instead of reading as a swap.
	it('names the Doula who stays, and says the one chosen is added', async () => {
		const jo: VisitAssignee = { staffId: 'staff-4', name: 'Jo Mercer', employmentType: 'employee', nameable: true };
		await setupPutOn({ ...nobodyOnIt, doulas: [{ staffId: 'staff-2', name: 'Priya Raman', openVisits: 0 }] }, ['owner', 'doula'], {
			assignees: [...roster, jo]
		});
		await openChange('Doula');

		await expect.element(testPage.getByRole('group', { name: 'Who joins Priya Raman?' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add this Doula' })).toBeVisible();
		expect(whoIsTheDoula().elements()).toHaveLength(0);
		expect(saveTheDoula().elements()).toHaveLength(0);
	});

	// #2569: past DOULA_RADIOS_MAX Doulas, a select, as on Start work.
	describe('with more Doulas than DOULA_RADIOS_MAX', () => {
		const many: VisitAssignee[] = Array.from({ length: DOULA_RADIOS_MAX + 1 }, (_, index) => ({
			staffId: `staff-${index + 1}`,
			name: `Doula Number${index + 1}`,
			employmentType: 'employee',
			nameable: true
		}));

		it('asks as a select and puts the chosen Doula on', async () => {
			await setupPutOn(nobodyOnIt, ['owner', 'doula'], { assignees: many });
			await openChange('Doula');

			expect(testPage.getByRole('radio').elements()).toHaveLength(0);
			await testPage.getByLabelText('Who is the Doula?').selectOptions('staff-2');
			await saveTheDoula().click();

			expect(apiFetchWithSession).toHaveBeenCalledWith(
				'/api/practices/practice-1/engagements/engagement-1/attachments/staff-2',
				{ method: 'PUT' }
			);
		});

		it('refuses a save with nobody chosen, and points at the select', async () => {
			await setupPutOn(nobodyOnIt, ['owner', 'doula'], { assignees: many });
			await openChange('Doula');

			await saveTheDoula().click();

			await expect.element(testPage.getByRole('link', { name: 'Select who the Doula is' })).toBeVisible();
		});
	});

	it('refuses a save with nobody chosen, and points at the question', async () => {
		await setupPutOn(nobodyOnIt, ['owner', 'doula']);
		await openChange('Doula');
		apiFetchWithSession.mockClear();

		await saveTheDoula().click();

		await expect.element(testPage.getByRole('link', { name: 'Select who the Doula is' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(expect.stringContaining('/attachments/'), { method: 'PUT' });
	});

	it('puts the chosen Doula on, names her, says so, and reads On call and the ledger again', async () => {
		await setupPutOn(nobodyOnIt, ['owner', 'doula']);
		await openChange('Doula');
		apiFetchWithSession.mockClear();

		await testPage.getByRole('radio', { name: 'Priya Raman' }).click();
		await saveTheDoula().click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/engagement-1/attachments/staff-2',
			{ method: 'PUT' }
		);
		await expect.element(testPage.getByText('Priya Raman is on this work.')).toHaveFocus();
		await expect.element(statusLine().getByText('Priya Raman', { exact: true })).toBeVisible();
		await vi.waitFor(() => {
			expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/engagements/engagement-1/on-call');
			expect(apiFetchWithSession).toHaveBeenCalledWith('/api/practices/practice-1/activity?engagement=engagement-1');
		});
	});

	it('says "You are on this work." when the reader chooses herself', async () => {
		await setupPutOn(nobodyOnIt, ['owner', 'doula'], {
			attachResponse: () =>
				jsonResponse({ engagementId: 'engagement-1', doulas: [{ staffId: 'staff-1', name: 'Renata Alvarez', openVisits: 0 }], canAttachSelf: false })
		});
		await openChange('Doula');

		await testPage.getByRole('radio', { name: 'Renata Alvarez (you)' }).click();
		await saveTheDoula().click();

		await expect.element(testPage.getByText('You are on this work.')).toHaveFocus();
	});

	it('shows the refusal and keeps the question open when the BFF refuses', async () => {
		await setupPutOn(nobodyOnIt, ['owner', 'doula'], {
			attachResponse: () => jsonResponse('This work has completed, so nobody can be put on it.', 409)
		});
		await openChange('Doula');

		await testPage.getByRole('radio', { name: 'Priya Raman' }).click();
		await saveTheDoula().click();

		await expect
			.element(testPage.getByText('This work has completed, so nobody can be put on it.').first())
			.toBeVisible();
		await expect.element(whoIsTheDoula()).toBeVisible();
	});

	it('keeps the one press for a reader who is the only Doula she could put on', async () => {
		await setupPutOn(nobodyOnIt, ['owner', 'doula'], { assignees: [defined(roster[0]), defined(roster[2])] });
		await openChange('Doula');

		await expect.element(putMeOnIt()).toBeVisible();
		expect(whoIsTheDoula().elements()).toHaveLength(0);
	});
});

/*
 * #911: the pickers were drawn from the Practice-wide roster, which
 * cannot know anything about *this* Engagement -- so an Owner or Admin
 * saw a contractor's name, picked it, and met a `400` she had no way to
 * anticipate. The fixture's roster makes every third member a contractor
 * and attaches none of them here, so `staff-4` is exactly that person.
 * The BFF still refuses the write whatever this screen drew: see
 * api/internal/visit/nameable_test.go.
 */
describe('who can be named on a Visit at this Engagement (#911)', () => {
	beforeEach(atVisits);
	// The unattached contractor the fixture's own roster produces.
	const unattached = 'Guadalupe Fernández-Castellanos';
	const unattachedOption = `${unattached} (cannot be named yet)`;

	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	// She is marked, not dropped: a contractor who has not accepted an
	// Offer is precisely the person an Admin is trying to get onto the
	// birth, and losing her name would read as "she is not on the roster".
	// And she stays choosable -- a bare `disabled` option carries no
	// reason, so choosing her is what produces one.
	it('lists an unattached contractor by name, marked, and still choosable', async () => {
		await setupWithRoster();
		await openAddVisit();

		const picker = visitPicker();
		await expect.element(picker).toBeVisible();
		const option = picker.getByRole('option', { name: unattachedOption });
		expect(option.elements()).toHaveLength(1);
		expect(option.element().hasAttribute('disabled')).toBe(false);
	});

	// One derived list, both pickers -- two independently filtered lists on
	// one page is the failure this ticket exists to close.
	it('marks her the same way in the reassign picker', async () => {
		await setupWithRoster();
		await reassignVisit(0);

		const picker = reassignPicker();
		await expect.element(picker).toBeVisible();
		expect(picker.getByRole('option', { name: unattachedOption }).elements()).toHaveLength(1);
	});

	// What the marker means and what changes it, in text, before anybody
	// has to choose a name to find out -- not conveyed by color and not by
	// a bare `disabled` attribute.
	it('says in text what the marker means', async () => {
		await setupWithRoster();
		await openAddVisit();

		await expect
			.element(testPage.getByText('(cannot be named yet): no accepted Offer for this work').first())
			.toBeVisible();
	});

	// #1228: ErrorSummary's own contract ("a clean form never reaches
	// here... this cannot steal focus from someone who has not submitted")
	// assumes its errors only ever arrive from a submit. #911's own live
	// block does not -- it fires the instant an ineligible name is picked
	// -- so the summary has to wait for an actual submit attempt even
	// though the inline field error (unchanged since #911) shows at once.
	it('marks an ineligible pick on the field at once, without mounting the summary or moving focus', async () => {
		await setupWithRoster();
		await openAddVisit();
		const picker = visitPicker();
		await expect.element(picker).toBeVisible();

		await picker.selectOptions(unattachedOption);

		await expect.element(picker).toHaveAttribute('aria-invalid', 'true');
		await expect.element(testPage.getByRole('heading', { name: 'There is a problem' })).not.toBeInTheDocument();
	});

	// The hard block: the request is never sent, and the refusal names the
	// act that changes it (GOV.UK's error-message rule).
	it('blocks the create submit rather than letting the BFF 400 be the first news', async () => {
		await setupWithRoster();
		await openAddVisit();
		await visitPicker().selectOptions(unattachedOption);
		apiFetchWithSession.mockClear();
		await testPage.getByRole('button', { name: 'Add Visit' }).click();

		expect(apiFetchWithSession).not.toHaveBeenCalled();
		// .first() -- #1228's ErrorSummary repeats the message as a link, so
		// it now appears twice on screen (the summary and the field).
		await expect
			.element(
				testPage.getByText(new RegExp(`^${unattached} is a contractor who has not accepted`)).first()
			)
			.toBeVisible();
	});

	it('blocks the reassign submit the same way, with the summary once she has tried', async () => {
		await setupWithRoster();
		await reassignVisit(0);
		await reassignPicker().selectOptions(unattachedOption);
		await expect.element(testPage.getByRole('heading', { name: 'There is a problem' })).not.toBeInTheDocument();
		apiFetchWithSession.mockClear();
		await testPage.getByRole('button', { name: 'Reassign the Visit', exact: true }).click();

		expect(apiFetchWithSession).not.toHaveBeenCalled();
		await expect.element(testPage.getByRole('heading', { name: 'There is a problem' })).toBeVisible();
	});

	// The caller's own row takes the self rule, not the named-colleague
	// one: `assignee` (api/internal/visit/roles.go) takes the self path
	// whenever the requested id equals the caller's own, so the fixture's
	// Owner -- herself a contractor Doula with no attachment here -- is
	// accepted by the write when she names herself, and the picker must
	// not block a write the BFF allows.
	it('offers the caller herself without the marker, though she is an unattached contractor', async () => {
		await setupWithRoster();
		await openAddVisit();

		const picker = visitPicker();
		await expect.element(picker).toBeVisible();
		// "(you)" is #909's own marking of her row; what matters here is
		// that "(cannot be named yet)" is not on it.
		expect(
			picker.getByRole('option', { name: 'Anne-Marie Ochieng-Whitfield (you)' }).elements()
		).toHaveLength(1);
	});
});

/*
 * #943: the Engagement hub is the only screen that records ADR-0015's
 * birth outcome. The section's own states are BirthOutcomeSection's
 * spec; what is asserted here is the wiring only -- that the hub reads
 * the two fields off `engagement.Detail`, draws the control for a reader
 * who may record and never for a contractor Doula, and puts to #293's
 * own endpoint.
 */
describe('the birth outcome section', () => {
	const unrecorded: Detail = { ...fixtureDetail, birthOutcome: undefined, pregnancyEndedOn: undefined };

	interface OutcomeOptions {
		detail?: Detail;
		roles?: string[];
		isContractor?: boolean;
	}

	async function setupOutcome({
		detail = fixtureDetail,
		roles = ['owner', 'doula'],
		isContractor = false
	}: OutcomeOptions = {}) {
		await testPage.viewport(3200, 900);
		apiFetchWithSession.mockResolvedValue(jsonResponse('not available', 403));
		await render(Page, {
			data: { ...detail, session: { ...sessionFor(roles), isContractor } }
		});
	}

	it("reads a recorded outcome off the Engagement's own read", async () => {
		await setupOutcome();
		await openSection('Birth outcome');

		await expect.element(testPage.getByRole('heading', { name: 'Birth outcome' })).toBeVisible();
		await expect.element(testPage.getByText('The baby was born alive', { exact: true })).toBeVisible();
	});

	it("offers a contractor Doula no way to record it, matching the BFF's own refusal", async () => {
		await setupOutcome({ detail: unrecorded, roles: ['doula'], isContractor: true });
		await openSection('Birth outcome');

		await expect.element(testPage.getByText('Nothing recorded yet')).toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Record this outcome' }))
			.not.toBeInTheDocument();
	});

	it('puts what was entered to the birth-outcome endpoint, and reads it back', async () => {
		await setupOutcome({ detail: unrecorded });
		await openSection('Birth outcome');
		await testPage.getByLabelText('Not known how the pregnancy ended').click();
		apiFetchWithSession.mockClear();
		apiFetchWithSession.mockImplementation((path: string) =>
			Promise.resolve(
				path.endsWith('/birth-outcome')
					? jsonResponse({ engagementId: 'engagement-1', birthOutcome: 'unknown' })
					: jsonResponse('not available', 403)
			)
		);
		await testPage.getByRole('button', { name: 'Record this outcome' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/engagement-1/birth-outcome',
			expect.objectContaining({ method: 'PUT' })
		);
		await expect
			.element(testPage.getByText('Not known how the pregnancy ended').first())
			.toBeVisible();
	});
});

// #874: ADR-0015's kind is mutable in both directions while the
// pregnancy is still expected, so unlike the birth outcome above there is
// no correction dialog -- a single named button offering the one other
// value, the same bare-command shape the status section's own
// reopen/activate moves use. The one exception is the upgrade,
// postpartum -> birth, once a birth outcome is recorded ("attending a
// birth that has already happened means nothing", ADR-0015) -- the
// fixture's own Engagement already carries one (`birthOutcome:
// 'live_birth'`), so every test below that offers 'Change to Postpartum'
// is exercising the downgrade, which carries no such caveat.
describe('the Kind section (#874)', () => {
	interface KindOptions {
		detail?: Detail;
		roles?: string[];
		isContractor?: boolean;
	}

	async function setupKind({
		detail = fixtureDetail,
		roles = ['owner', 'doula'],
		isContractor = false
	}: KindOptions = {}) {
		await testPage.viewport(3200, 900);
		apiFetchWithSession.mockResolvedValue(jsonResponse('not available', 403));
		await render(Page, {
			data: { ...detail, session: { ...sessionFor(roles), isContractor } }
		});
	}

	it("reads what the Practice sold off the Engagement's own read, as a two-part toggle", async () => {
		await setupKind();
		await openSection('Kind of care');

		await expect.element(careHalf('Birth')).toBeChecked();
		await expect.element(careHalf('Postpartum')).not.toBeChecked();
	});

	it("offers a contractor Doula no way to change it, matching the BFF's own refusal", async () => {
		await setupKind({ roles: ['doula'], isContractor: true });
		await openSection('Kind of care');

		await expect.element(summaryCard().getByText('Birth', { exact: true })).toBeVisible();
		expect(summaryCard().getByRole('group', { name: 'Kind of care' }).elements()).toHaveLength(0);
	});

	// ADR-0015: "the product stops offering a postpartum -> birth change
	// once the birth outcome is recorded." The fixture's own Engagement
	// carries a recorded outcome, so a postpartum Engagement built from it
	// is exactly this state: the Birth half is unavailable, and says why.
	it("refuses the upgrade once a birth outcome is recorded, matching the BFF's own refusal", async () => {
		await setupKind({ detail: { ...fixtureDetail, kind: 'postpartum' } });
		await openSection('Kind of care');
		apiFetchWithSession.mockClear();

		await expect.element(careHalf('Birth')).toHaveAttribute('aria-disabled', 'true');
		await expect.element(summaryCard().getByText('Birth is not offered once a birth outcome is recorded.')).toBeVisible();
		await careHalf('Birth').click({ force: true });

		expect(callsTo('/kind')).toHaveLength(0);
	});

	// The other side of the same rule: a postpartum Engagement whose
	// pregnancy is still expected -- #874's own motivating case, a Client
	// who decides she wants a birth doula too -- still offers the upgrade.
	it('offers the upgrade while the pregnancy is still expected (no birth outcome recorded)', async () => {
		await setupKind({
			detail: { ...fixtureDetail, kind: 'postpartum', birthOutcome: undefined, pregnancyEndedOn: undefined }
		});
		await openSection('Kind of care');

		await expect.element(careHalf('Birth')).not.toHaveAttribute('aria-disabled');
	});

	it('puts the other kind to the kind endpoint on one press, reads it back and says so', async () => {
		await setupKind();
		await openSection('Kind of care');
		apiFetchWithSession.mockClear();
		// Scoped to the `/kind` path rather than a blanket
		// `mockResolvedValue`: every other section on this page is still
		// mid-fetch behind its own "not available" 403.
		apiFetchWithSession.mockImplementation((path: string) =>
			Promise.resolve(
				path.endsWith('/kind')
					? jsonResponse({ engagementId: 'engagement-1', kind: 'postpartum' })
					: jsonResponse('not available', 403)
			)
		);

		await careHalf('Postpartum').click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(
			'/api/practices/practice-1/engagements/engagement-1/kind',
			expect.objectContaining({ method: 'PUT', body: JSON.stringify({ kind: 'postpartum' }) })
		);
		await expect.element(careHalf('Postpartum')).toBeChecked();
		// The fixture's own birth outcome rides along unchanged, so this
		// Engagement is now the state ADR-0015's upgrade caveat describes.
		await expect.element(careHalf('Birth')).toHaveAttribute('aria-disabled', 'true');
		await expect.element(testPage.getByText('Now set to Postpartum.')).toBeVisible();
	});

	it('shows the refusal when the BFF rejects the change', async () => {
		await setupKind();
		await openSection('Kind of care');
		apiFetchWithSession.mockClear();
		apiFetchWithSession.mockImplementation((path: string) =>
			Promise.resolve(
				jsonResponse(
					path.endsWith('/kind') ? 'only a Practice Owner, Admin or Doula can do that' : 'not available',
					403
				)
			)
		);

		await careHalf('Postpartum').click();

		await expect
			.element(testPage.getByText('only a Practice Owner, Admin or Doula can do that').first())
			.toBeVisible();
		await expect.element(careHalf('Birth')).toBeChecked();
	});
});

/*
 * #666: this page's Visits DataTable renders its per-Visit actions into
 * both of the component's trees, so every id in that snippet -- the
 * visually-hidden name span each button is described by, and the reassign,
 * schedule and notes LabeledField ids, which the hint and error ids under
 * them are derived from -- was emitted twice per Visit. Nothing asserted
 * over this page with a non-empty Visits list before, which is why it
 * survived: an id under a `display: none` ancestor is invisible to axe's
 * own duplicate-id rules.
 */
describe('id uniqueness across DataTable two trees (#666)', () => {
	beforeEach(atVisits);
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('emits no duplicate id with a non-empty Visits list on screen', async () => {
		await setupWithRoster();

		// Each row's Change is described by a name span in both trees, and
		// the open change form's ids sit beside them (#1999), so the
		// assertion covers both.
		await reassignVisit(0);
		await expect.element(reassignPicker()).toBeVisible();

		expect(findDuplicateIds(document)).toEqual([]);
	});
});

/*
 * #2002 and #2003: what a reader sees about money on this page. A
 * contractor Doula who holds neither Owner nor Admin reads her own agreed
 * fee and never the Practice's Invoices (ADR-0008, as amended on #282);
 * everyone else reads the Invoice list as before. `respond` is the
 * fixture's; a test that needs the create to answer overrides that one
 * path.
 */
async function setupMoney(
	reader: typeof session,
	detail: Detail = fixtureDetail,
	respondOverride?: (path: string, init?: RequestInit) => Response | Promise<Response> | undefined
) {
	await testPage.viewport(3200, 900);
	const respond = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) =>
		Promise.resolve(respondOverride?.(path, init) ?? respond(path))
	);
	await render(Page, { data: { ...detail, session: reader } });
}

const contractorReader = sessionFor(['doula'], 'staff-9', true);

const openInvoice = {
	id: 'invoice-open',
	contractId: 'contract-1',
	status: 'open',
	amountCents: 50_000,
	currency: 'usd',
	createdAt: '2026-11-01T15:00:00Z',
	raisedOn: '2026-11-01',
	dueOn: '2099-12-01',
	reference: 'INV-0001',
	billingMode: 'by_hand',
	refundedCents: 0,
	refundableCents: 0,
	reversible: false,
	daysOverdue: 0,
	paymentProcessing: false
};

function invoiceListReads(): unknown[] {
	return apiFetchWithSession.mock.calls.filter(
		([path, init]) => String(path).endsWith('/contract/invoices') && init?.method !== 'POST'
	);
}

describe('what a reader sees about money (#2002, #2003)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('shows a contractor her own fee in the Contract section, and the day she accepted it', async () => {
		await setupMoney(contractorReader);
		await openSection('Contract');

		await expect.element(testPage.getByRole('heading', { name: 'Your fee' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'The Client\'s Contract' })).toBeVisible();
		await expect.element(testPage.getByText('$12,620.00')).toBeVisible();
		await expect.element(testPage.getByText('You accepted the Offer on Jul 22, 2026.')).toBeVisible();
	});

	it('tells a contractor which words are her terms and which are the Client’s Contract (#2958)', async () => {
		await setupMoney(contractorReader);
		await openSection('Contract');

		await expect.element(testPage.getByText('Read the Client’s Contract text')).toBeVisible();
		await expect.element(testPage.getByText('Read the Contract text')).not.toBeInTheDocument();
	});

	it('keeps the Contracts a voided one replaced as history under their own anchors (#2958)', async () => {
		await setupMoney(session);
		await openSection('Contract');

		await expect.element(testPage.getByRole('heading', { name: 'Earlier Contract' })).toBeVisible();
		await expect.element(testPage.getByText('Jul 2, 2026 by Anne-Marie Ochieng-Whitfield')).toBeVisible();
	});

	it('shows a contractor the terms she accepted beside her fee (#2269)', async () => {
		await setupMoney(contractorReader, {
			...fixtureDetail,
			yourFee: { amountCents: 45_000, acceptedOn: '2026-10-27', terms: 'Backup for the birth, on call from 38 weeks.' }
		});
		await openSection('Contract');

		await expect.element(testPage.getByText('Your terms', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Backup for the birth, on call from 38 weeks.')).toBeVisible();
	});

	it('draws no fee row for a reader the BFF sends no fee', async () => {
		await setupMoney(sessionFor(['owner']), { ...fixtureDetail, yourFee: undefined });
		await openSection('Contract');

		await expect.element(testPage.getByText(/^Aug 14(, 2026)? as Anne-Marie Ochieng-Whitfield$/)).toBeVisible();
		await expect.element(testPage.getByText('Your fee')).not.toBeInTheDocument();
	});

	it("shows a contractor each Invoice's date and status, and says what she does not see, as information (#2094)", async () => {
		await setupMoney(contractorReader, fixtureDetail, (path, init) =>
			path.endsWith('/contract/invoices') && init?.method !== 'POST'
				? jsonResponse({ items: contractorInvoices, hasMore: false, openCount: 5, overdueCount: 2, nextDueOn: '2026-12-01' })
				: undefined
		);
		await openSection('Invoices');

		const invoices = testPage.getByRole('region', { name: 'Invoices', exact: true });
		await expect.element(invoices.getByText(/^Sent Aug 1(, 2026)?$/).last()).toBeVisible();
		await expect.element(invoices.getByText('Overdue').last()).toBeVisible();
		await expect
			.element(testPage.getByText("These are the Client's bills from this Practice. You see when each is due and where it stands, not amounts."))
			.toBeVisible();
		// The state line says how many are open and when, from the BFF's counts and never
		// the rows loaded, and never an amount (#2755, #2991).
		await expect.element(invoices.getByText(/5 Invoices open, 2 overdue, next due Dec 1(, 2026)?\./)).toBeVisible();
		expect(invoiceListReads()).toHaveLength(1);
});

	it('records a Payment from the placed section, says so, and reads the list again', async () => {
		await setupMoney(sessionFor(['owner']), fixtureDetail, (path, init) => {
			if (path.endsWith('/payments') && init?.method === 'POST') return jsonResponse({}, 201);
			if (!path.endsWith('/contract/invoices')) return;
			return jsonResponse({ items: [openInvoice], hasMore: false, owed: { owedCents: 50_000, overdueCents: 0 }, contractBilling: { priceCents: 50_000, billedCents: 50_000, unbilledCents: 0 } });
		});
		await openSection('Invoices');

		await testPage.getByRole('button', { name: 'Record payment' }).click();
		await testPage.getByRole('radio', { name: 'Check' }).click();
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await testPage.getByRole('button', { name: 'Confirm and record' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: /recorded/ })).toBeVisible();
		await vi.waitFor(() => expect(invoiceListReads()).toHaveLength(2));
	});

	it('still says a Payment is recorded when the Superbills cannot be read again, and says so there (#4100)', async () => {
		let isRecorded = false;
		await setupMoney(sessionFor(['owner']), fixtureDetail, (path, init) => {
			if (path.endsWith('/payments') && init?.method === 'POST') {
				isRecorded = true;
				return jsonResponse({}, 201);
			}
			if (path.endsWith('/superbills')) return isRecorded ? jsonResponse('down', 500) : undefined;
			if (!path.endsWith('/contract/invoices')) return;
			return jsonResponse({ items: [openInvoice], hasMore: false, owed: { owedCents: 50_000, overdueCents: 0 }, contractBilling: { priceCents: 50_000, billedCents: 50_000, unbilledCents: 0 } });
		});
		await openSection('Invoices');

		await testPage.getByRole('button', { name: 'Record payment' }).click();
		await testPage.getByRole('radio', { name: 'Check' }).click();
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await testPage.getByRole('button', { name: 'Confirm and record' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: /recorded/ })).toBeVisible();
		await openSection('Superbills');
		await expect.element(testPage.getByText('The Superbills may be out of date. They could not be refreshed.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).toBeVisible();
	});
});

// #2271: each contractor's fee, and the Practice's record of paying it.
function doulaFeesSection() {
	return testPage.getByRole('region', { name: 'Doula fees', exact: true });
}

function doulaFeeReads(): unknown[] {
	return apiFetchWithSession.mock.calls.filter(([path]) => String(path).endsWith('/doula-fees'));
}

function fixtureFee(staffId: string, doulaName: string) {
	return { attachmentId: 'attachment-1', staffId, doulaName, amountCents: 150_000, acceptedOn: '2026-08-02' };
}

describe('the Doula fees section (#2271)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('lists each fee for an Owner, records one paid, and reads the list again', async () => {
		await setupMoney(sessionFor(['owner']), fixtureDetail, (path, init) =>
			init?.method === 'POST' && path.endsWith('/doula-fees/attachment-1/payments')
				? jsonResponse({ id: 'fee-payment-9' }, 201)
				: undefined
		);
		await openSection('Doula fees');

		await expect.element(doulaFeesSection()).toBeVisible();
		await doulaFeesSection().getByRole('button', { name: 'Record fee payment' }).click();
		await testPage.getByRole('radio', { name: 'Check' }).click();
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await testPage.getByRole('button', { name: 'Confirm and record' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: /Recorded: Anne-Marie Ochieng-Whitfield paid \$4,500\.00/ })).toBeVisible();
		expect(doulaFeeReads()).toHaveLength(2);
	});

	it('says the second of two Doulas with one name has no agreed fee (#3296)', async () => {
		const twins = [
			{ staffId: 'staff-1', name: 'Lena Vasquez', openVisits: 0 },
			{ staffId: 'staff-2', name: 'Lena Vasquez', openVisits: 0 }
		];
		await setupMoney(sessionFor(['owner']), { ...fixtureDetail, doulas: twins }, (path) =>
			path.endsWith('/doula-fees')
				? jsonResponse({ items: [fixtureFee('staff-1', 'Lena Vasquez')] })
				: undefined
		);
		await openSection('Doula fees');

		await expect.element(doulaFeesSection().getByText('No agreed fee: Lena Vasquez')).toBeVisible();
	});

	it('still lists a Doula on the work when the fee on file is owed to one who has left (#3296)', async () => {
		const onTheWork = [{ staffId: 'staff-2', name: 'Bo Ng', openVisits: 0 }];
		await setupMoney(sessionFor(['owner']), { ...fixtureDetail, doulas: onTheWork }, (path) =>
			path.endsWith('/doula-fees')
				? jsonResponse({ items: [fixtureFee('staff-gone', 'Bo Ng')] })
				: undefined
		);
		await openSection('Doula fees');

		await expect.element(doulaFeesSection().getByText('No agreed fee: Bo Ng')).toBeVisible();
	});

	it('reads each ended Attachment as a span once care is marked complete, without a reload (#2605)', async () => {
		let isCompleted = false;
		await setupMoney(sessionFor(['owner']), fixtureDetail, (path, init) => {
			if (init?.method === 'PATCH' && path.endsWith('/status')) {
				isCompleted = true;
				return jsonResponse({ status: 'completed', statusMoves: ['active'] });
			}
			if (isCompleted && path.endsWith('/doula-fees')) {
				return jsonResponse({ items: doulaFees.map((fee) => ({ ...fee, endedOn: fee.endedOn ?? '2026-11-01' })) });
			}
			return;
		});
		await openSection('Doula fees');
		await expect.element(doulaFeesSection().getByText(/on this work since Jul 2/).first()).toBeVisible();

		await openChange('care phase');
		await testPage.getByLabelText('The work finished as agreed').click();
		await testPage.getByRole('dialog').getByRole('button', { name: 'End care' }).click();

		await openSection('Doula fees');
		await expect.element(doulaFeesSection().getByText(/^Jul 2.* to Nov 1/).first()).toBeVisible();
		await expect.element(doulaFeesSection().getByText(/on this work since Jul 2/)).not.toBeInTheDocument();
	});

	it('removes a payment recorded by mistake, and reads the list again', async () => {
		await setupMoney(sessionFor(['owner']), fixtureDetail, (path, init) =>
			init?.method === 'POST' && path.endsWith('/payments/fee-payment-1/reverse')
				? jsonResponse({ id: 'fee-payment-10' }, 201)
				: undefined
		);
		await openSection('Doula fees');

		await doulaFeesSection().getByRole('button', { name: 'Remove payment' }).click();
		await testPage.getByLabelText('Reason').fill('Paid twice by mistake');
		await testPage.getByRole('button', { name: 'Continue' }).click();
		await testPage.getByRole('button', { name: 'Confirm and remove' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Payment to Persephone Ochieng-Whitfield removed.' })).toBeVisible();
		expect(doulaFeeReads()).toHaveLength(2);
	});

	it('leaves the section out for a reader the BFF refuses', async () => {
		await setupMoney(contractorReader, { ...fixtureDetail, hasDoulaFees: false }, (path) =>
			path.endsWith('/doula-fees') ? jsonResponse({ code: 'FORBIDDEN', message: 'no' }, 403) : undefined
		);
		await openSection('Messages');

		await expect.element(testPage.getByRole('region', { name: 'Messages', exact: true })).toBeVisible();
		await expect.element(doulaFeesSection()).not.toBeInTheDocument();
		expect(testPage.getByRole('link', { name: /^Doula fees/ }).elements()).toHaveLength(0);
	});

	it('leaves the section out when no Doula has a fee', async () => {
		await setupMoney(sessionFor(['owner']), { ...fixtureDetail, hasDoulaFees: false }, (path) =>
			path.endsWith('/doula-fees') ? jsonResponse({ items: [] }) : undefined
		);
		await openSection('Messages');

		await expect.element(testPage.getByRole('region', { name: 'Messages', exact: true })).toBeVisible();
		await expect.element(doulaFeesSection()).not.toBeInTheDocument();
		expect(testPage.getByRole('link', { name: /^Doula fees/ }).elements()).toHaveLength(0);
	});

	// #2492: the Engagement read says a fee exists, so the heading and its
	// link are on the page before the fees read lands, not added after.
	it('stands from the first frame when the Engagement has a fee, before the fees read lands', async () => {
		await setupMoney(sessionFor(['owner']), fixtureDetail, (path) =>
			path.endsWith('/doula-fees') ? new Promise<Response>(() => {}) : undefined
		);
		await openSection('Doula fees');

		await expect.element(doulaFeesSection()).toBeVisible();
		await expect.element(doulaFeesSection().getByRole('status', { name: 'Loading the Doula fees' })).toBeVisible();
	});

	it('says so when the fees cannot be read', async () => {
		await setupMoney(sessionFor(['owner']), fixtureDetail, (path) =>
			path.endsWith('/doula-fees') ? jsonResponse({ message: 'Something went wrong' }, 500) : undefined
		);
		await openSection('Doula fees');

		await expect.element(doulaFeesSection().getByText('We could not load the Doula fees.')).toBeVisible();
	});
});

// #2004: the thread is read first and its form opens only when asked;
// a Client with no portal account cannot read a Message, so the form is
// not offered and the section says why and what to do.
function messagesSection() {
	return testPage.getByRole('region', { name: 'Messages', exact: true });
}

describe('the Messages section (#2004)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('never scrolls the page when the thread is read after the section opened from the address', async () => {
		const scrolled: Element[] = [];
		vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
			scrolled.push(this);
		});
		const original = pageState.url;
		try {
			pageState.url = new URL('https://example.test/#messages');
			const respond = toApiResponder(fixture);
			let release = () => {};
			await renderWithFixtureResponder(
				(path) =>
					path.includes('/messages')
						? new Promise<Response>((resolve) => {
								release = () => resolve(Promise.resolve(respond(path)));
							})
						: undefined,
				{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' }
			);
			await expect.element(testPage.getByRole('status', { name: 'Loading the Messages' })).toBeVisible();

			release();
			await expect.element(messagesSection().getByRole('textbox')).toBeVisible();
			await new Promise((resolve) => { setTimeout(resolve, 50); });

			expect(scrolled.filter((element) => element.closest('.thread'))).toHaveLength(0);
		} finally {
			pageState.url = original;
			vi.restoreAllMocks();
		}
	});

	it('offers no form to a Client never invited, says why, and offers the invite', async () => {
		await setupMoney(sessionFor(['owner']));
		await openSection('Messages');

		await expect
			.element(messagesSection().getByText(/No Messages yet\. .* has not set up Client sign-in yet\./))
			.toBeVisible();
		expect(messagesSection().getByRole('textbox').elements()).toHaveLength(0);
		await expect.element(messagesSection().getByRole('button', { name: /^Invite .+ to sign in$/ })).toBeVisible();
	});

	it('says in the Messages section that the Client is invited, in the words the Contract tab uses (#3767)', async () => {
		await setupMoney(sessionFor(['owner']), fixtureDetail, (path) =>
			path.endsWith('/portal-invite') ? invited() : undefined
		);
		await openSection('Messages');

		await messagesSection().getByRole('button', { name: /^Invite .+ to sign in$/ }).click();

		await expect
			.element(messagesSection().getByRole('status').filter({ hasText: /is invited to sign in\./ }))
			.toHaveFocus();
		await expect.element(messagesSection().getByText(/accept-invite#token=token-1/)).toBeVisible();
		expect(messagesSection().getByRole('button', { name: /^Invite .+ to sign in$/ }).elements()).toHaveLength(0);
	});

	it('says the thread opens once a pending invite is accepted', async () => {
		await setupMoney(sessionFor(['owner']), { ...fixtureDetail, clientPortalInviteStatus: 'invited', clientPortalInviteDelivery: 'pending' });
		await openSection('Messages');

		await expect
			.element(
				messagesSection().getByText(`The thread opens once ${fixtureDetail.clientName} has set up Client sign-in.`)
			)
			.toBeVisible();
		expect(messagesSection().getByRole('button', { name: /^Invite .+ to sign in$/ }).elements()).toHaveLength(0);
	});

	it('says an erased Client was erased in the Messages section, asking for no email address (#2994)', async () => {
		await setupMoney(sessionFor(['owner']), { ...fixtureDetail, clientStanding: 'erased', clientHasEmail: false });
		await openSection('Messages');

		await expect.element(messagesSection().getByText('This Client was erased, so no message can be sent.')).toBeVisible();
		expect(messagesSection().getByText(/email address/).elements()).toHaveLength(0);
		expect(messagesSection().getByRole('button', { name: /^Invite .+ to sign in$/ }).elements()).toHaveLength(0);
	});

	it('says an email address comes first when the Client has none', async () => {
		await setupMoney(sessionFor(['owner']), { ...fixtureDetail, clientHasEmail: false });
		await openSection('Messages');

		await expect.element(messagesSection().getByText(/has no email address on file/)).toBeVisible();
		expect(messagesSection().getByRole('button', { name: /^Invite .+ to sign in$/ }).elements()).toHaveLength(0);
	});

	it('has the reply row open for a Client with a portal account, and sends', async () => {
		await setupMoney(
			sessionFor(['owner']),
			{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' },
			(path, init) =>
				path.endsWith('/messages') && init?.method === 'POST'
					? jsonResponse(
							{
								messageId: 'message-9',
								senderType: 'staff',
								senderId: 'staff-1',
								senderName: 'Renata Alvarez',
								body: 'See you Thursday.',
								createdAt: '2026-10-26T15:00:00Z'
							},
							201
						)
					: undefined
		);
		await openSection('Messages');

		const field = messagesSection().getByRole('textbox', { name: `Message ${fixtureDetail.clientName.split(' ', 1)[0]}` });
		await expect.element(field).toBeVisible();
		await field.fill('See you Thursday.');
		await messagesSection().getByRole('button', { name: 'Send', exact: true }).click();

		await expect.element(messagesSection().getByRole('status').filter({ hasText: 'Message sent.' })).toBeVisible();
		await expect.element(messagesSection().getByText('See you Thursday.', { exact: true })).toBeVisible();
		await expect.element(field).toHaveFocus();
	});

	it('reads the newest message, and whether the Client is waiting on a reply (#2104)', async () => {
		const fromClient = {
			messageId: 'message-2',
			senderType: 'client',
			senderId: 'client-1',
			senderName: 'Camille',
			body: 'Thursday works. See you at 2.',
			createdAt: '2026-10-24T15:00:00Z'
		};
		const fromStaff = {
			...fromClient,
			messageId: 'message-1',
			senderType: 'staff',
			senderName: 'Priya Raman',
			body: 'Thursday at 2?',
			createdAt: '2026-10-23T15:00:00Z'
		};
		await setupMoney(sessionFor(['owner']), fixtureDetail, (path) =>
			path.includes('/messages') ? jsonResponse({ items: [fromClient, fromStaff], hasMore: false }) : undefined
		);
		await openSection('Messages');

		// The newest Message is the thread's own bubble, under the state line (#2755).
		await expect.element(messagesSection().getByText('Thursday works. See you at 2.')).toBeVisible();
		expect(messagesSection().getByText(/^Unanswered since/).elements()).toHaveLength(0);
	});

	it('reads the thread when Messages is picked after another line', async () => {
		const thread = Array.from({ length: 12 }, (_, index) => ({
			messageId: `message-${index}`,
			senderType: index % 2 === 0 ? 'client' : 'staff',
			senderId: index % 2 === 0 ? 'client-1' : 'staff-1',
			senderName: index % 2 === 0 ? 'Amara Osei' : 'Priya Raman',
			body: `Message ${index}, long enough to take a line or two once it is drawn in the thread, so the thread is taller than the screen.`,
			createdAt: `2026-10-23T15:${String(index).padStart(2, '0')}:00Z`
		}));
		await testPage.viewport(1280, 800);
		await setupMoney(sessionFor(['owner']), fixtureDetail, (path) =>
			path.includes('/messages') ? jsonResponse({ items: thread, hasMore: false }) : undefined
		);
		await openSection('Birth Plan');
		await openSection('Messages');

		await expect.element(messagesSection().getByText(/Message \d+, long enough/).first()).toBeVisible();
	});

	it('draws no Unanswered row once Staff has answered (#2104)', async () => {
		await setupMoney(sessionFor(['owner']), fixtureDetail, (path) =>
			path.includes('/messages')
				? jsonResponse({
						items: [
							{
								messageId: 'message-1',
								senderType: 'staff',
								senderId: 'staff-1',
								senderName: 'Priya Raman',
								body: 'Thursday at 2?',
								createdAt: '2026-10-23T15:00:00Z'
							}
						],
						hasMore: false
					})
				: undefined
		);
		await openSection('Messages');

		await expect.element(messagesSection().getByText('Thursday at 2?')).toBeVisible();
		expect(messagesSection().getByText('Unanswered').elements()).toHaveLength(0);
	});
});

describe('how the Contract and the Plans came to be (#2104)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('says when the Contract was signed and sent, and by whom, and when the Birth Plan was last edited', async () => {
		await setupMoney(sessionFor(['owner']));
		await openSection('Contract');

		await expect.element(testPage.getByText(/^Aug 14(, 2026)? as Anne-Marie Ochieng-Whitfield$/)).toBeVisible();
		await expect.element(testPage.getByText(/^Aug 12(, 2026)? by Anne-Marie Ochieng-Whitfield$/)).toBeVisible();
		await openSection('Birth Plan');
		await expect.element(testPage.getByText(/^Aug 26(, 2026)? by Priyanka Venkataraman-Solberg$/)).toBeVisible();
	});
});

function askedPaths() {
	return apiFetchWithSession.mock.calls.map(([path]) => String(path));
}

describe('the reads the page asks for are the ones it may and has (#2591, #2601)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('does not ask for a Plan or a Contract that has not been started', async () => {
		const detail = { ...fixtureDetail, hasCarePlan: false, hasBirthPlan: false, hasContract: false };
		await setupMoney(sessionFor(['owner']), detail);
		await openSection('Care Plan');

		await expect.element(testPage.getByRole('heading', { name: 'Care Plan' })).toBeVisible();
		await expect.poll(() => askedPaths().some((path) => path.includes('/activity?engagement='))).toBe(true);
		expect(askedPaths().filter((path) => path.includes('/plans/') || path.endsWith('/contract'))).toEqual([]);
	});

	it('asks for the Plans and the Contract that exist', async () => {
		const detail = { ...fixtureDetail, hasCarePlan: true, hasBirthPlan: true, hasContract: true };
		await setupMoney(sessionFor(['owner']), detail);

		await expect
			.poll(() => askedPaths().filter((path) => path.includes('/plans/') || path.endsWith('/contract')))
			.toHaveLength(3);
	});

	it.each([
		['a Doula', sessionFor(['doula'], 'staff-9')],
		['a contractor Doula', contractorReader]
	])('does not ask %s for the roster, the Doula fees or the Offers', async (_name, reader) => {
		await setupMoney(reader);

		await expect.poll(() => askedPaths().some((path) => path.includes('/activity?engagement='))).toBe(true);
		expect(
			askedPaths().filter(
				(path) => path.endsWith('/visit-assignees') || path.endsWith('/doula-fees') || path.endsWith('/offers')
			)
		).toEqual([]);
	});

	it('asks an Owner for the roster, the Doula fees and the Offers', async () => {
		await setupMoney(sessionFor(['owner']));

		await expect
			.poll(() =>
				askedPaths().filter(
					(path) => path.endsWith('/visit-assignees') || path.endsWith('/doula-fees') || path.endsWith('/offers')
				)
			)
			.toHaveLength(3);
	});
});

// #2331: an act the BFF records on the Engagement is on its ledger at once.
function activityReads(): unknown[] {
	return apiFetchWithSession.mock.calls.filter(([path]) => String(path).includes('/activity'));
}

async function setupSendContract(sendResponse: () => Response) {
	await setupWithContract(
		() => {
			const respond = toApiResponder(fixture);
			apiFetchWithSession.mockImplementation((path: string) => {
				if (path.endsWith('/contract/send')) return Promise.resolve(sendResponse());
				if (path.endsWith('/contract')) return Promise.resolve(jsonResponse(draftOf()));
				return respond(path);
			});
		},
		{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' }
	);
	await vi.waitFor(() => expect(activityReads()).toHaveLength(1));
}

describe('the ledger is read again after an act (#2331)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('reads the ledger again once the Contract is sent', async () => {
		await setupSendContract(() => jsonResponse(draftOf({ status: 'sent' })));
		await openSection('Contract');

		await testPage.getByRole('button', { name: 'Send Contract' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Contract sent.' })).toBeVisible();
		await vi.waitFor(() => expect(activityReads()).toHaveLength(2));
	});

	it('leaves the ledger as it was when sending the Contract is refused', async () => {
		await setupSendContract(() => jsonResponse('contract is no longer a draft', 409));
		await openSection('Contract');

		await testPage.getByRole('button', { name: 'Send Contract' }).click();

		await expect.element(testPage.getByText('contract is no longer a draft')).toBeVisible();
		expect(activityReads()).toHaveLength(1);
	});

	it('reads the ledger again once the Contract is saved (#2520)', async () => {
		await setupWithContract(
			() => {
				const respond = toApiResponder(fixture);
				apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
					if (path.endsWith('/contract') && init?.method === 'PUT') {
						return Promise.resolve(jsonResponse(draftOf()));
					}
					if (path.endsWith('/contract')) return Promise.resolve(jsonResponse(draftOf()));
					return respond(path);
				});
			},
			{ ...fixtureDetail, clientPortalInviteStatus: 'accepted' }
		);
		await openSection('Contract');
		await vi.waitFor(() => expect(activityReads()).toHaveLength(1));

		await testPage.getByRole('button', { name: 'Change the Draft Contract' }).click();
		await testPage.getByLabelText('Scope of service').fill('Two prenatal Visits and the birth');
		await testPage.getByRole('button', { name: 'Save Contract' }).click();

		await expect.element(testPage.getByRole('status').filter({ hasText: 'Contract saved.' })).toBeVisible();
		await vi.waitFor(() => expect(activityReads()).toHaveLength(2));
	});
});

// #3148: a Practice that fell to one Doula, with a Visit still booked under the one who left.
describe('a Practice that fell to one Doula (#3148)', () => {
	beforeEach(atVisits);
	const leftVisit = {
		visitId: 'visit-left',
		staffId: 'staff-9',
		staffName: 'Lena Vasquez',
		createdAt: '2026-09-01T15:00:00Z',
		scheduledAt: '2099-09-02T15:00:00Z',
		type: 'prenatal',
		isOffEngagement: true
	};

	async function setupFellToOne() {
		await testPage.viewport(3200, 900);
		const respond = toApiResponder(fixture);
		apiFetchWithSession.mockImplementation((path: string) => {
			if (path.endsWith('/visit-assignees')) return Promise.resolve(aloneOnTheRoster());
			if (path.includes('/visits')) return Promise.resolve(jsonResponse({ upcoming: [], items: [leftVisit], hasMore: false }));
			return respond(path);
		});
		await render(Page, {
			data: {
				...fixtureDetail,
				doulas: [{ staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', openVisits: 0 }],
				session: sessionFor(['owner', 'doula'], 'staff-1')
			}
		});
	}

	it('shows whose Visit it is, and that she is no longer on this work', async () => {
		await setupFellToOne();

		await expect.element(visitsLog().getByText('Lena Vasquez', { exact: true })).toBeVisible();
		await expect.element(visitsLog().getByText('Removed')).toBeVisible();
	});

	it('does not ask who a new Visit is for, and still names the one Doula left', async () => {
		await setupFellToOne();
		await openAddVisit();

		expect(visitPicker().elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('button', { name: 'Add Visit' })).toBeVisible();
		await expect.element(visitsLog().getByText('Lena Vasquez', { exact: true })).toBeVisible();
	});

	it('offers no Remove where nobody else could take the work over, the Doula who left not counting', async () => {
		await setupFellToOne();
		await expect.element(testPage.getByRole('link', { name: /^Anne-Marie Ochieng-Whitfield$/ })).toBeVisible();

		expect(changeButton('Doula')).toBeUndefined();
	});
});

// #2596, #3039: taking a Doula off, from "Remove" beside her name in the Doulas dialog.
const aloneOnTheRoster = () =>
	jsonResponse({
		items: [{ staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield', employmentType: 'employee', nameable: true }]
	});

const takeOffLink = () => testPage.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true });
const openDoulas = () => openChange('Doula');

async function setupTakeOff(
	doulas: Detail['doulas'],
	roles: string[],
	takeOffAnswer: () => Response = () => jsonResponse({ engagementId: 'engagement-1', doulas: [], canAttachSelf: false })
) {
	await testPage.viewport(3200, 900);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (init?.method === 'DELETE' && /\/attachments\/[^/]+$/.test(path)) return Promise.resolve(takeOffAnswer());
		return Promise.resolve(jsonResponse('not available', 403));
	});
	await render(Page, { data: { ...fixtureDetail, doulas, session: sessionFor(roles, 'staff-1') } });
	// The Doula acts are drawn once the roster has answered; wait for it so a spec never reads the screen before.
	if (roles.includes('owner')) {
		await vi.waitFor(() => {
			if (apiFetchWithSession.mock.calls.every(([path]) => !String(path).includes('/visit-assignees'))) {
				throw new Error('the roster has not been read yet');
			}
		});
		await new Promise((done) => { setTimeout(done, 50); });
	}
}

describe('taking a Doula off the Engagement (#2596)', () => {
	const lena = { staffId: 'staff-3', name: 'Lena Vasquez', openVisits: 3 };
	const priya = { staffId: 'staff-2', name: 'Priya Raman', openVisits: 0 };

	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('is offered to an Owner or an Admin where somebody is on it, and to nobody else', async () => {
		await setupTakeOff([lena, priya], ['owner']);
		await openDoulas();

		await expect.element(takeOffLink().first()).toBeVisible();
	});

	// #3665: one Doula on is still the one act, Change, and the Remove is in what it opens.
	it('keeps the one act, Change, where one Doula is on, and opens the confirm from what it opens', async () => {
		await setupTakeOff([lena], ['owner']);
		await expect.poll(() => changeButton('Doula')?.textContent.trim()).toBe('Change');
		await openDoulas();
		await takeOffLink().click();

		await expect.element(testPage.getByRole('heading', { name: 'Remove Lena Vasquez from this work?' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Remove Lena Vasquez from this work?' }).elements()).toHaveLength(1);
	});

	it('keeps "Change" and the list where two Doulas are on', async () => {
		await setupTakeOff([lena, priya], ['owner']);

		expect(changeButton('Doula')?.textContent.trim()).toBe('Change');
		await openDoulas();
		await expect.element(testPage.getByRole('dialog', { name: 'Doulas' })).toBeVisible();
	});

	it.each([
		['a Doula', ['doula'], [lena]],
		['an Owner with nobody on it', ['owner'], []]
	])('is not offered to %s', async (_name, roles, doulas) => {
		await setupTakeOff(doulas, roles);
		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		expect(changeButton('Doula')).toBeUndefined();
		expect(takeOffLink().elements()).toHaveLength(0);
	});

	it('goes straight to the confirm naming the Doula whose "Remove" was pressed', async () => {
		await setupTakeOff([lena, priya], ['owner']);
		await openDoulas();
		await testPage.getByRole('button', { name: 'Remove', exact: true }).nth(1).click();

		await expect.element(testPage.getByRole('heading', { name: 'Remove Priya Raman from this work?' })).toBeVisible();
		expect(testPage.getByText('Who comes off?').elements()).toHaveLength(0);
	});

	it('confirms by name, takes her off, and says what is left to move', async () => {
		await setupTakeOff([lena], ['owner']);
		await openDoulas();
		await takeOffLink().click();

		await expect.element(testPage.getByRole('heading', { name: 'Remove Lena Vasquez from this work?' })).toBeVisible();
		await expect
			.element(testPage.getByText("We will email Lena Vasquez to say so. Lena Vasquez still has 3 Visits that haven't happened yet. They stay with Lena Vasquez until you reassign them."))
			.toBeVisible();
		await testPage.getByRole('button', { name: 'Remove Lena Vasquez' }).click();

		await expect
			.element(
				testPage.getByText(
					"Lena Vasquez is removed from this work. We emailed Lena Vasquez to say so. 3 Visits that haven't happened yet are still Lena Vasquez's. Reassign each one under Visits."
				)
			)
			.toBeVisible();
		expect(takeOffLink().elements()).toHaveLength(0);
	});

	it('leaves her on, with the refusal said in the dialog, when the BFF refuses', async () => {
		await setupTakeOff([lena], ['owner'], () => jsonResponse('Only an Owner or an Admin can do that.', 403));
		await openDoulas();
		await takeOffLink().click();
		await testPage.getByRole('button', { name: 'Remove Lena Vasquez' }).click();

		await expect.element(testPage.getByText('Only an Owner or an Admin can do that.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(takeOffLink()).toBeVisible();
		expect(changeButton('Doula')?.textContent.trim()).toBe('Change');
		expect(apiFetchWithSession.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toHaveLength(1);
	});

	it('confirms in the Doula\'s own row, not in a dialog over the Doulas dialog, and Cancel gives the row back', async () => {
		await setupTakeOff([lena, priya], ['owner']);
		await openDoulas();
		await testPage.getByRole('button', { name: 'Remove', exact: true }).nth(1).click();

		await expect.element(testPage.getByRole('heading', { name: 'Remove Priya Raman from this work?' })).toHaveFocus();
		expect(document.querySelectorAll('dialog[open]')).toHaveLength(1);
		await testPage.getByRole('button', { name: 'Cancel' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Remove', exact: true }).nth(1)).toHaveFocus();
		expect(testPage.getByRole('heading', { name: 'Remove Priya Raman from this work?' }).elements()).toHaveLength(0);
	});

	it('closes on Close with nobody taken off', async () => {
		await setupTakeOff([lena, priya], ['owner']);
		await openDoulas();

		await testPage.getByRole('button', { name: 'Close' }).click();

		await expect.element(takeOffLink()).not.toBeInTheDocument();
		expect(apiFetchWithSession.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
	});

	it('sits in the Doulas dialog with the add beside each Remove, and the panel holds the one Change', async () => {
		await testPage.viewport(3200, 900);
		apiFetchWithSession.mockResolvedValue(jsonResponse('not available', 403));
		await render(Page, {
			data: { ...fixtureDetail, doulas: [lena, priya], canAttachSelf: true, session: sessionFor(['owner', 'doula'], 'staff-1') }
		});

		expect(putMeOnIt().elements()).toHaveLength(0);
		expect(takeOffLink().elements()).toHaveLength(0);
		await openDoulas();
		await expect.element(putMeOnIt()).toBeVisible();
		await expect.element(takeOffLink().first()).toBeVisible();
	});
});

/*
 * The header's status line and the facts at a glance (#2755). The status
 * line's words are one `<dl>` of labeled items; a spec reads its text as a
 * whole because a fact about the line's order and its omissions has no
 * accessible query of its own (the `.status-line` is the header's one line).
 */
const beforeTheBirth: Detail = { ...fixtureDetail, birthOutcome: undefined, pregnancyEndedOn: undefined };
// The facts' words alone: the acts beside them and the spaces between cells are not part of what it says.
const statusLineText = () => {
	const line = document.querySelector('.under-title')?.cloneNode(true) as HTMLElement | undefined;
	if (!line) return;
	for (const button of line.querySelectorAll('button')) button.remove();
	return line.textContent.replaceAll(/\s+/g, ' ').trim();
};

describe('the header status line, and the facts at a glance (#2755)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('says the care phase, the due day with how far along, and the Doulas', async () => {
		await renderWithFixtureResponder(undefined, beforeTheBirth);

		await expect.poll(statusLineText).toMatch(/^\d+ weeks, due Mar 1(, 2027)?$/);
	});

	it('says no weeks for a due day more than 40 weeks away', async () => {
		await renderWithFixtureResponder(undefined, { ...beforeTheBirth, dueDate: '2099-01-01' });

		await expect.poll(statusLineText).toMatch(/^Due Jan 1, 2099$/);
		expect(statusLineText()).not.toContain('weeks');
	});

	it('says the birth day and how long postpartum after a live birth, and no due day', async () => {
		await renderWithFixtureResponder();

		await expect.poll(statusLineText).toMatch(/^Born Aug 14, \d+ (weeks|days?) postpartum$/);
		expect(statusLineText()).not.toContain('Due');
	});

	it.each(['loss', 'unknown'])('says nothing is postpartum and no due day after %s', async (outcome) => {
		await renderWithFixtureResponder(undefined, { ...fixtureDetail, birthOutcome: outcome });

		await expect.poll(() => statusLineText() !== undefined || document.querySelector('h1') !== null).toBe(true);
		expect(statusLineText() ?? '').not.toContain('postpartum');
		expect(statusLineText()).not.toContain('Due');
		expect(statusLineText()).not.toContain('Born');
	});

	it('opens the Add a Visit form from the address, as it did when the header held the link', async () => {
		const original = pageState.url;
		try {
			pageState.url = new URL('https://example.test/#add-visit');
			await renderWithFixtureResponder();

			await expect.element(testPage.getByRole('heading', { name: 'Add a Visit' })).toBeVisible();
		} finally {
			pageState.url = original;
		}
	});

	it('puts "Add a Visit" in the Visits section, beside its state line, and moves focus to the form', async () => {
		await renderWithFixtureResponder();
		await openSection('Visits');

		await testPage.getByRole('button', { name: 'Add a Visit' }).click();
		await expect.element(testPage.getByLabelText('Day', { exact: true })).toHaveFocus();
		expect(testPage.getByRole('link', { name: 'Add a Visit' }).elements()).toHaveLength(0);
	});

	it('draws no "Add a Visit" for a reader who can neither pick a colleague nor log her own', async () => {
		await setupWithRoster(jsonResponse('not permitted to read this', 403), ['admin']);

		await expect.element(testPage.getByRole('link', { name: 'Message the Client' })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Add a Visit' }).elements()).toHaveLength(0);
	});

	it('says on the Contract line that a void was asked for, while the fixture holds an open request', async () => {
		await renderWithFixtureResponder();

		await expect.element(testPage.getByRole('link', { name: 'Contract' })).toHaveAccessibleDescription(/Void requested/);
	});

	it('says on the Contract line when it was signed, with no void asked for', async () => {
		await renderWithFixtureResponder((path) =>
			path.endsWith('/contract')
				? Promise.resolve(jsonResponse({ ...fixtureContract, voidRequests: [] }))
				: undefined
		);

		await expect
			.element(line(/^Contract/))
			.toHaveAttribute('href', '#contract');
	});

	it('says the Contract could not be read, never a state it did not read', async () => {
		await renderWithFixtureResponder((path) =>
			path.endsWith('/contract') ? Promise.resolve(jsonResponse('down', 500)) : undefined
		);

		await expect.element(testPage.getByRole('link', { name: 'Contract' })).toHaveAccessibleDescription(/could not be read/i);
	});

	it('says there is no Contract yet', async () => {
		await renderWithFixtureResponder((path) =>
			path.endsWith('/contract') ? Promise.resolve(jsonResponse('none', 404)) : undefined
		);

		await expect.element(line(/^Contract/)).toBeVisible();
	});

	it("says the next Visit from the Visits read's own next, with who it is with", async () => {
		await renderWithFixtureResponder((path) =>
			path.includes('/visits')
				? Promise.resolve(
						jsonResponse({
							upcoming: [],
							items: [],
							hasMore: false,
							next: {
								visitId: 'visit-9',
								staffId: 'staff-2',
								staffName: 'Priya Raman',
								createdAt: '2026-10-01T15:00:00Z',
								scheduledAt: '2099-11-19T15:00:00Z',
								type: 'prenatal',
								isOffEngagement: false
							}
						})
					)
				: undefined
		);

		await expect
			.element(line(/^Visits/))
			.toHaveAttribute('href', '#visits');
	});

	it('says no Visit is scheduled when the read names none', async () => {
		await renderWithFixtureResponder((path) =>
			path.includes('/visits') ? Promise.resolve(jsonResponse({ upcoming: [], items: [], hasMore: false })) : undefined
		);

		await openMore();
		await expect.element(line(/^Visits/)).toBeVisible();
	});

	it('says the next Visit once the read finds one, though the Engagement had none when it loaded', async () => {
		await renderWithFixtureResponder(
			(path) =>
				path.includes('/visits')
					? Promise.resolve(
							jsonResponse({
								upcoming: [],
								items: [],
								hasMore: false,
								next: {
									visitId: 'visit-9',
									staffId: 'staff-2',
									staffName: 'Priya Raman',
									createdAt: '2026-10-01T15:00:00Z',
									scheduledAt: '2099-11-19T15:00:00Z',
									type: 'prenatal',
									isOffEngagement: false
								}
							})
						)
					: undefined,
			{ ...fixtureDetail, hasVisits: false }
		);

		await expect.element(line(/^Visits/)).toBeVisible();
	});

	it('says the Visits could not be read, with no link', async () => {
		await renderWithFixtureResponder((path) =>
			path.includes('/visits') ? Promise.resolve(jsonResponse('down', 500)) : undefined
		);

		await expect.element(testPage.getByRole('link', { name: 'Visits' })).toHaveAccessibleDescription(/could not be read/i);
		expect(testPage.getByRole('link', { name: /^Visits.*Next / }).elements()).toHaveLength(0);
	});

	it('says what is overdue and since when', async () => {
		await renderWithFixtureResponder((path) =>
			path.endsWith('/contract/invoices')
				? Promise.resolve(
						jsonResponse({
							items: [],
							hasMore: false,
							contractBilling: { priceCents: 450_000, billedCents: 40_000, unbilledCents: 410_000 },
							owed: { owedCents: 40_000, overdueCents: 40_000, oldestOverdueOn: '2020-11-01' }
						})
					)
				: undefined
		);

		await expect
			.element(testPage.getByRole('link', { name: 'Invoices' }))
			.toHaveAccessibleDescription('$400.00 overdue');
		await openSection('Invoices');
		await expect.element(testPage.getByRole('region', { name: 'Invoices', exact: true }).getByText('$400.00 overdue since Nov 1, 2020')).toBeVisible();
	});

	it('draws no Owed fact for a contractor, whose Invoices carry no money', async () => {
		await testPage.viewport(3200, 900);
		apiFetchWithSession.mockResolvedValue(jsonResponse('not available', 403));
		await render(Page, {
			data: { ...fixtureDetail, session: { ...sessionFor(['doula']), isContractor: true } }
		});

		await expect.element(line(/^Visits/)).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Invoices' })).not.toHaveAccessibleDescription(/\$/);
	});
});

// #2755: the Messages, Activity and failure states the record's sections open with.
function threadOf(count: number, newestSender: 'client' | 'staff') {
	return Array.from({ length: count }, (_, index) => {
		const number = count - index;
		const isNewest = index === 0;
		const senderType = isNewest ? newestSender : (number % 2 === 0 ? 'staff' : 'client');
		return {
			messageId: `message-${number}`,
			senderType,
			senderId: `${senderType}-1`,
			senderName: senderType === 'client' ? 'Pat Client' : 'Priya Raman',
			body: `Thread message ${number}`,
			createdAt: `2026-10-${String(10 + number).padStart(2, '0')}T15:00:00Z`
		};
	});
}

describe("the record's section states and failures (#2755)", () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('says a thread is unanswered since when, and shows from the last Staff Message with the rest on request', async () => {
		await renderWithFixtureResponder((path, init) =>
			!init && path.includes('/messages')
				? Promise.resolve(jsonResponse({ items: threadOf(7, 'client'), hasMore: false }))
				: undefined
		);

		await openSection('Messages');
		const messages = testPage.getByRole('region', { name: 'Messages', exact: true });
		await expect.element(messages.getByText('Thread message 7')).toBeVisible();
		expect(messages.getByText(/^Thread message \d$/).elements()).toHaveLength(2);

		await messages.getByRole('button', { name: 'All messages' }).click();

		expect(messages.getByText(/^Thread message \d$/).elements()).toHaveLength(7);
		expect(messages.getByRole('button', { name: 'All messages' }).elements()).toHaveLength(0);
	});

	it('says a thread is answered when the newest Message is the Practice’s', async () => {
		await renderWithFixtureResponder((path, init) =>
			!init && path.includes('/messages')
				? Promise.resolve(jsonResponse({ items: threadOf(2, 'staff'), hasMore: false }))
				: undefined
		);

		await openSection('Messages');
		const messages = testPage.getByRole('region', { name: 'Messages', exact: true });
		await expect.element(messages.getByText('Thread message 2')).toBeVisible();
		expect(messages.getByText(/^Unanswered since/).elements()).toHaveLength(0);
	});

	it('makes each Activity kind a real link in the address, and follows it with a navigation that keeps scroll and focus', async () => {
		const respond = toApiResponder(fixture);
		const withNextPage = async (path: string) => {
			const response = await respond(path);
			return jsonResponse({ ...((await response.json()) as object), hasMore: true });
		};
		await renderWithFixtureResponder((path, init) => (!init && /\/activity(\?|$)/.test(path) ? withNextPage(path) : undefined));
		await openSection('Activity');
		const activity = testPage.getByRole('region', { name: 'Activity', exact: true });

		await expect.element(activity.getByRole('link', { name: 'All', exact: true })).toHaveAttribute('aria-current', 'true');
		const money = activity.getByRole('link', { name: 'Money', exact: true });
		await expect.element(money).toHaveAttribute('href', '/practices/practice-1/engagements/engagement-1?activity=money#activity');
		await money.click();

		expect(goto).toHaveBeenCalledWith('/practices/practice-1/engagements/engagement-1?activity=money#activity', { reset: false });
	});

	it('reads the kind from the address: only the Activity is read again, marked current, and says when it holds nothing', async () => {
		const original = pageState.url;
		try {
			pageState.url = new URL('https://example.test/?activity=money#activity');
			await renderWithFixtureResponder((path) =>
				path.includes('/activity?kind=money') ? Promise.resolve(jsonResponse({ items: [], hasMore: false })) : undefined
			);
			const activity = testPage.getByRole('region', { name: 'Activity', exact: true });

			await expect.element(activity.getByRole('link', { name: 'Money', exact: true })).toHaveAttribute('aria-current', 'true');
			await expect.element(activity.getByText('Nothing of this kind yet.')).toBeVisible();
			expect(askedPaths().some((path) => path.includes('/activity?kind=money'))).toBe(true);
		} finally {
			pageState.url = original;
		}
	});

	it('says the Visits could not be loaded, with Try again that reads them once more', async () => {
		let isFailing = true;
		await renderWithFixtureResponder((path, init) =>
			!init && isFailing && path.includes('/visits') ? Promise.resolve(jsonResponse('down', 500)) : undefined
		);
		await openSection('Visits');
		const visits = testPage.getByRole('region', { name: 'Visits', exact: true });

		await expect.element(visits.getByText('We could not load the Visits.')).toBeVisible();
		isFailing = false;
		await visits.getByRole('button', { name: 'Try again' }).click();

		await expect.element(visits.getByRole('heading', { name: 'Coming up' })).toBeVisible();
		expect(visits.getByText('We could not load the Visits.').elements()).toHaveLength(0);
	});

	it('goes back from a picked section to the list at 320px, and puts focus on that section’s line', async () => {
		await renderWithFixtureResponder();
		await testPage.viewport(320, 900);
		await openSection('Visits');

		await testPage.getByRole('link', { name: fixtureDetail.clientDisplayName, exact: true }).click();

		await expect
			.element(testPage.getByRole('link', { name: /^Visits/ }))
			.toHaveFocus();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});
});

// #2755, round 3: the Client's phone is the facts' sixth, the last Visit is one
// link from the Visits' state line, and a Visit that happened is changed in Notes.
function clientRead(phone: string | undefined, extra: Record<string, unknown> = {}) {
	return (path: string) =>
		/\/clients\/[^/]+$/.test(path)
			? Promise.resolve(
					jsonResponse({
						id: 'client-1',
						givenName: 'Anne-Marie',
						...(phone && { phone }),
						email: 'client@example.test',
						resolvedFields: [],
						engagements: [],
						standing: 'live',
						...extra
					})
				)
			: undefined;
}

describe("the Client's phone as a fact (#2755, round 3)", () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('draws the number in the header as a link that calls', async () => {
		await renderWithFixtureResponder(clientRead('585-555-0142'));

		const link = testPage.getByRole('link', { name: 'Call Anne-Marie, (585) 555-0142' });
		await expect.element(link).toHaveAttribute('href', 'tel:+15855550142');
	});

	it('draws no call link in the header with no number on file, or for an erased Client (#3040)', async () => {
		await renderWithFixtureResponder(clientRead(undefined));
		await expect.element(testPage.getByRole('link', { name: 'Message the Client' })).toBeVisible();
		expect(testPage.getByRole('link', { name: /^Call / }).elements()).toHaveLength(0);
	});

	it('draws no call link for an erased Client who still has a number (#3040)', async () => {
		await renderWithFixtureResponder(clientRead('585-555-0142', { erasedAt: '2026-11-01T00:00:00Z' }));

		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		expect(testPage.getByRole('link', { name: /^Call / }).elements()).toHaveLength(0);
	});

	it('sends a Client whose record was joined to another to the one it was joined to', async () => {
		await renderWithFixtureResponder((path: string) =>
			/\/clients\/[^/]+$/.test(path) ? Promise.resolve(jsonResponse({ id: 'client-1', standing: 'merged', mergedInto: 'client-9' })) : undefined
		);

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/practices/practice-1/clients/client-9', { replace: true }));
	});
});

const visitsResponder = (path: string, init?: unknown) => {
	if (init !== undefined || !path.includes('/visits')) return;
	return Promise.resolve(
		jsonResponse({
			upcoming: [],
			items: [
				visitRow('v-3', 'Logged Last', '2026-09-01T15:00:00Z'),
				visitRow('v-2', 'Aug Eighteen', '2026-08-03T15:00:00Z', '2026-08-18T15:00:00Z')
			],
			hasMore: false,
			last: visitRow('v-2', 'Aug Eighteen', '2026-08-03T15:00:00Z', '2026-08-18T15:00:00Z')
		})
	);
};

describe('the last Visit and Change into Notes (#2755, round 3)', () => {
	beforeEach(atVisits);
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('names the last Visit in the state line as a link to its row', async () => {
		await renderWithFixtureResponder(visitsResponder);

		const link = testPage.getByRole('link', { name: 'Last Visit: Tue Aug 18' });
		await expect.element(link).toHaveAttribute('href', '#visit-v-2');
	});

	it('puts focus in Notes, the caret at its end, when an Earlier Visit is changed', async () => {
		await renderWithFixtureResponder(visitsResponder);
		await expect.element(visitsLog().getByText(/^Prenatal, Aug Eighteen/)).toBeVisible();

		// The unscheduled Visit is first, the earlier one second.
		await changeVisit(1);

		await expect.element(testPage.getByLabelText('Notes', { exact: true })).toHaveFocus();
	});
});

describe('Compose and the payment check step return focus (#2755, round 3)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('opens Messages and focuses the reply field from "Message the Client"', async () => {
		await renderWithFixtureResponder(undefined, { ...fixtureDetail, clientPortalInviteStatus: 'accepted' });

		await testPage.getByRole('link', { name: 'Message the Client' }).click();

		await expect.element(messagesSection().getByRole('textbox')).toHaveFocus();
		expect(messagesSection().getByRole('button', { name: 'Write a message' }).elements()).toHaveLength(0);
	});
});

describe('the record after round 3 (#2991)', () => {
	beforeEach(atVisits);
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('puts "Add a Visit" before the Last Visit link', async () => {
		await renderWithFixtureResponder(visitsResponder);

		const link = testPage.getByRole('link', { name: 'Last Visit: Tue Aug 18' });
		await expect.element(link).toBeVisible();
		const add = testPage.getByRole('button', { name: 'Add a Visit' }).first().element();
		expect(add.compareDocumentPosition(link.element()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('loads the page that holds the last Visit when it is not among the rows loaded', async () => {
		const older = visitRow('v-2', 'Aug Eighteen', '2026-08-03T15:00:00Z', '2026-08-18T15:00:00Z');
		await renderWithFixtureResponder((path, init) => {
			if (path.endsWith('/visits/list')) return Promise.resolve(jsonResponse({ upcoming: [], items: [older], hasMore: false }));
			if (init !== undefined || !path.includes('/visits')) return;
			return Promise.resolve(
				jsonResponse({
					upcoming: [],
					items: [visitRow('v-3', 'Logged Last', '2026-09-01T15:00:00Z')],
					hasMore: true,
					nextCursor: 'page-2',
					last: older
				})
			);
		});

		await testPage.getByRole('link', { name: 'Last Visit: Tue Aug 18' }).click();

		await expect.element(visitsLog().getByText(/^Prenatal, Aug Eighteen/)).toBeVisible();
		await expect.poll(() => document.activeElement?.id).toBe('visit-v-2');
	});

	it('reads the BFF\'s next page from "Show earlier Visits", and focuses the first Visit it brought (#3030)', async () => {
		const older = visitRow('v-2', 'Aug Eighteen', '2026-08-03T15:00:00Z', '2026-08-18T15:00:00Z');
		await renderWithFixtureResponder((path, init) => {
			if (path.endsWith('/visits/list')) return Promise.resolve(jsonResponse({ upcoming: [], items: [older], hasMore: false }));
			if (init !== undefined || !path.includes('/visits')) return;
			return Promise.resolve(
				jsonResponse({
					upcoming: [],
					items: [visitRow('v-3', 'Sep First', '2026-09-01T15:00:00Z', '2026-09-02T15:00:00Z')],
					hasMore: true,
					nextCursor: 'page-2'
				})
			);
		});
		expect(visitsLog().getByText(/^Prenatal, Aug Eighteen/).elements()).toHaveLength(0);

		await visitsLog().getByRole('button', { name: 'Show earlier Visits' }).click();

		await expect.poll(() => document.activeElement?.id).toBe('visit-v-2');
		await expect.element(visitsLog().getByText(/^Prenatal, Sep First/)).toBeVisible();
		expect(visitsLog().getByRole('button', { name: 'Show earlier Visits' }).elements()).toHaveLength(0);
	});

	it('says an earlier page could not be read, and offers Try again (#3030)', async () => {
		await renderWithFixtureResponder((path, init) => {
			if (path.endsWith('/visits/list')) return Promise.resolve(jsonResponse('the page is down', 500));
			if (init !== undefined || !path.includes('/visits')) return;
			return Promise.resolve(
				jsonResponse({
					upcoming: [],
					items: [visitRow('v-3', 'Sep First', '2026-09-01T15:00:00Z', '2026-09-02T15:00:00Z')],
					hasMore: true,
					nextCursor: 'page-2'
				})
			);
		});

		await visitsLog().getByRole('button', { name: 'Show earlier Visits' }).click();

		await expect.element(visitsLog().getByRole('button', { name: 'Try again' })).toBeVisible();
		await expect.element(visitsLog().getByText('Sep First', { exact: false }).first()).toBeVisible();
	});

	it('says "No Visits yet." with Add a Visit when the Engagement has none (#3030)', async () => {
		await renderWithFixtureResponder((path, init) =>
			init || !path.includes('/visits') ? undefined : Promise.resolve(jsonResponse({ upcoming: [], items: [], hasMore: false }))
		);

		await expect.element(visitsLog().getByText('No Visits yet.')).toBeVisible();
		await expect.element(visitsLog().getByRole('button', { name: 'Add a Visit' })).toBeVisible();
		expect(visitsLog().getByRole('heading', { name: 'Coming up' }).elements()).toHaveLength(0);
	});
});

describe('an erased Client is offered no act the BFF refuses (#3000)', () => {
	beforeEach(atVisits);
	const erased = { ...fixtureDetail, clientStanding: 'erased' as const, clientHasEmail: false };
	const owner = sessionFor(['owner']);

	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('offers no Message the Client link in the header', async () => {
		await setupMoney(owner, erased);
		await openSection('Kind of care');

		await expect.element(testPage.getByRole('link', { name: 'Client record', exact: true })).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Message the Client' }).elements()).toHaveLength(0);
	});

	it('says no Invoice can be created, in place of Create Invoice and any email or Contract ask', async () => {
		await setupMoney(owner, erased);
		await openSection('Invoices');

		await expect.element(testPage.getByText('This Client was erased, so no Invoice can be created.')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Create Invoice' }).elements()).toHaveLength(0);
		expect(testPage.getByText(/Add one before creating an Invoice/).elements()).toHaveLength(0);
	});

	it('offers no Visit to add', async () => {
		await setupMoney(owner, erased);

		await expect.element(testPage.getByText('This Client was erased, so no Visit can be added.')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Add a Visit' }).elements()).toHaveLength(0);
	});

	it('offers no plan to start', async () => {
		await setupMoney(owner, erased, (path) => (path.includes('/plans/') ? jsonResponse('not found', 404) : undefined));
		await openSection('Care Plan');

		await expect
			.element(planSection('Care Plan').getByText('This Client was erased, so the Care Plan cannot be started.'))
			.toBeVisible();
		expect(testPage.getByRole('button', { name: /^Start the/ }).elements()).toHaveLength(0);
	});

	it('offers no work to offer on completed care', async () => {
		await setupMoney(owner, { ...fixtureDetail, status: 'completed', statusMoves: ['active'] });
		await openSection('Offers');

		await expect.element(testPage.getByText('Care is complete, so this work cannot be offered.')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Offer this work' }).elements()).toHaveLength(0);
	});

	it('offers no work to offer', async () => {
		await setupMoney(owner, erased);
		await openSection('Offers');

		await expect.element(testPage.getByText('This Client was erased, so this work cannot be offered.')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Offer this work' }).elements()).toHaveLength(0);
	});
});

const firstName = fixtureDetail.clientName.split(' ', 1)[0];
const signsInElsewhere =
	"Combine the two records: save this Client's details, and you will be asked whether the other record is the same person.";

interface InviteState {
	name: string;
	detail: Partial<Detail>;
	draft: string;
	empty: string;
	messages: string;
	offers: { draft: boolean; empty: boolean; messages: boolean };
}

const asBefore: InviteState[] = [
	{
		name: 'erased',
		detail: { clientStanding: 'erased', clientHasEmail: false },
		draft: 'This Client was erased, so nobody can be invited to sign in.',
		empty: 'This Client was erased, so nobody can be invited to sign in.',
		messages: 'This Client was erased, so no message can be sent.',
		offers: { draft: false, empty: false, messages: false }
	},
	{
		name: 'with no email address',
		detail: { clientHasEmail: false },
		draft: 'This Client has no email address on file. Add one before inviting this Client to sign in.',
		empty: 'This Client has no email address on file. Add one before inviting this Client to sign in.',
		messages: `${fixtureDetail.clientName} has no email address on file, so cannot be invited to sign in to read a message. Add an email address first.`,
		offers: { draft: false, empty: false, messages: false }
	},
	{
		name: 'who signs in through another record',
		detail: { clientPortalInviteStatus: 'refused' },
		draft: `This Client signs in through another record, so cannot sign a Contract sent from this one. ${signsInElsewhere}`,
		empty: `This Client signs in through another record, so cannot sign a Contract sent from this one. ${signsInElsewhere}`,
		messages: `${fixtureDetail.clientName} signs in through another record, so cannot read a message sent from this one. ${signsInElsewhere}`,
		offers: { draft: false, empty: true, messages: false }
	}
];

const opensOnceSignedIn = `The thread opens once ${fixtureDetail.clientName} has set up Client sign-in.`;
const lapsed = 'The last invitation did not arrive or can no longer be accepted.';
const newInvite = {
	draft: `Invite this Client to sign in again before sending the Contract. ${lapsed}`,
	empty: `Invite this Client to sign in again before sending the Contract. ${lapsed}`,
	messages: `${lapsed} ${opensOnceSignedIn}`,
	offers: { draft: true, empty: true, messages: true }
};

const inviteStates: InviteState[] = [
	...asBefore,
	{ name: 'whose invite expired', detail: { clientPortalInviteStatus: 'expired' }, ...newInvite },
	{ name: 'whose invite was withdrawn', detail: { clientPortalInviteStatus: 'revoked' }, ...newInvite },
	{ name: 'whose invite bounced', detail: { clientPortalInviteStatus: 'invited', clientPortalInviteDelivery: 'bounced' }, ...newInvite },
	{ name: 'whose invite was never sent', detail: { clientPortalInviteStatus: 'invited', clientPortalInviteDelivery: 'dead_lettered' }, ...newInvite },
	{
		name: 'never invited',
		detail: {},
		draft: 'Invite this Client to sign in before sending the Contract. The Contract can only be viewed and signed once Client sign-in is set up.',
		empty: `No Contract yet. ${firstName} has no sign-in yet.`,
		messages: `No Messages yet. ${fixtureDetail.clientName} has not set up Client sign-in yet.`,
		offers: { draft: true, empty: true, messages: true }
	},
	{
		name: 'whose invite can still be accepted',
		detail: { clientPortalInviteStatus: 'invited', clientPortalInviteDelivery: 'sent' },
		draft: 'Send Contract',
		empty: 'The Contract can only be viewed and signed once this Client has set up Client sign-in.',
		messages: opensOnceSignedIn,
		offers: { draft: false, empty: true, messages: false }
	}
];

const blockedInvites: { name: string; detail: Partial<Detail>; canSend: boolean }[] = [
	{ name: 'never invited', detail: {}, canSend: false },
	{ name: 'whose invite bounced', detail: { clientPortalInviteStatus: 'invited', clientPortalInviteDelivery: 'bounced' }, canSend: false },
	{ name: 'whose invite expired', detail: { clientPortalInviteStatus: 'expired' }, canSend: false },
	{ name: 'whose invite can still be accepted', detail: { clientPortalInviteStatus: 'invited', clientPortalInviteDelivery: 'complained' }, canSend: true }
];

async function expectBlocked(section: ReturnType<typeof contractRegion>) {
	await expect.element(section.getByText('Email address blocked', { exact: true })).toBeVisible();
	await expect.element(section.getByText('This address refused mail from DoulaCloud.')).toBeVisible();
	expect(inviteIn(section).elements()).toHaveLength(0);
}

const blockedLink = (section: ReturnType<typeof contractRegion>) => section.getByRole('link', { name: 'Blocked email addresses' });

const inviteIn = (section: ReturnType<typeof contractRegion>) =>
	section.getByRole('button', { name: `Invite ${firstName} to sign in` });

describe('what can be done about a Client\'s sign-in, in each section (#4117)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it.each(inviteStates)('on a Draft, for a Client $name', async ({ detail, draft, offers }) => {
		await setupWithContract(() => mockContract(draftOf()), { ...fixtureDetail, ...detail }, ownerSession);
		await openSection('Contract');

		await expect.element(contractRegion().getByRole('button', { name: 'Change the Draft Contract' })).toBeVisible();
		await expect.element(contractRegion().getByText(draft, { exact: true })).toBeVisible();
		expect(inviteIn(contractRegion()).elements()).toHaveLength(offers.draft ? 1 : 0);
	});

	it.each(inviteStates)('with no Contract yet, for a Client $name', async ({ detail, empty, offers }) => {
		await setupWithContract(() => mockNoContract(birthRateOnly), { ...fixtureDetail, ...detail }, ownerSession);
		await openSection('Contract');

		await expect.element(contractRegion().getByText(/^No Contract yet\./)).toBeVisible();
		await expect.element(contractRegion().getByText(empty, { exact: true })).toBeVisible();
		expect(inviteIn(contractRegion()).elements()).toHaveLength(offers.empty ? 1 : 0);
	});

	it.each(inviteStates)('in Messages, for a Client $name', async ({ detail, messages, offers }) => {
		await setupMoney(ownerSession, { ...fixtureDetail, ...detail });
		await openSection('Messages');

		await expect.element(messagesSection().getByText(messages, { exact: true })).toBeVisible();
		expect(messagesSection().getByRole('textbox').elements()).toHaveLength(0);
		expect(inviteIn(messagesSection()).elements()).toHaveLength(offers.messages ? 1 : 0);
	});

	it.each(blockedInvites)('says a blocked address is blocked on a Draft, for a Client $name', async ({ detail, canSend }) => {
		await setupWithContract(() => mockContract(draftOf()), { ...fixtureDetail, ...detail, clientEmailSuppressed: true }, ownerSession);
		await openSection('Contract');

		await expectBlocked(contractRegion());
		await expect.element(blockedLink(contractRegion())).toHaveAttribute('href', '/practices/practice-1/settings/blocked-addresses');
		expect(contractRegion().getByRole('button', { name: 'Send Contract' }).elements()).toHaveLength(canSend ? 1 : 0);
	});

	it.each(blockedInvites)('says a blocked address is blocked with no Contract yet, for a Client $name', async ({ detail }) => {
		await setupWithContract(() => mockNoContract(birthRateOnly), { ...fixtureDetail, ...detail, clientEmailSuppressed: true }, ownerSession);
		await openSection('Contract');

		await expectBlocked(contractRegion());
		await expect.element(blockedLink(contractRegion())).toHaveAttribute('href', '/practices/practice-1/settings/blocked-addresses');
		await expect.element(contractRegion().getByRole('button', { name: 'Create a Draft Contract' })).toBeVisible();
	});

	it.each(blockedInvites)('says a blocked address is blocked in Messages, for a Client $name', async ({ detail }) => {
		await setupMoney(ownerSession, { ...fixtureDetail, ...detail, clientEmailSuppressed: true });
		await openSection('Messages');

		await expectBlocked(messagesSection());
		await expect.element(messagesSection().getByText(opensOnceSignedIn)).toBeVisible();
		await expect.element(blockedLink(messagesSection())).toHaveAttribute('href', '/practices/practice-1/settings/blocked-addresses');
	});

	it('gives a Doula, who may not open Blocked email addresses, the fact and no link', async () => {
		await setupWithContract(
			() => mockContract(draftOf()),
			{ ...fixtureDetail, clientEmailSuppressed: true },
			sessionFor(['doula'])
		);
		await openSection('Contract');
		await expectBlocked(contractRegion());
		expect(blockedLink(contractRegion()).elements()).toHaveLength(0);

		await openSection('Messages');
		await expectBlocked(messagesSection());
		expect(blockedLink(messagesSection()).elements()).toHaveLength(0);
	});

	it('says nothing of the address to a Client who signs in already', async () => {
		await setupMoney(ownerSession, { ...fixtureDetail, clientPortalInviteStatus: 'accepted', clientEmailSuppressed: true });
		await openSection('Messages');

		await expect.element(messagesSection().getByRole('textbox')).toBeVisible();
		expect(messagesSection().getByText('Email address blocked').elements()).toHaveLength(0);
	});

	it('takes the invite out of both sections once it is sent from Messages', async () => {
		await setupMoney(ownerSession, { ...fixtureDetail, clientPortalInviteStatus: 'expired' }, (path) => {
			if (path.endsWith('/portal-invite')) return invited();
			return path.endsWith('/contract') ? jsonResponse(draftOf()) : undefined;
		});
		await openSection('Messages');
		await inviteIn(messagesSection()).click();

		await expect.element(messagesSection().getByRole('status').filter({ hasText: /is invited to sign in\./ })).toHaveFocus();
		expect(inviteIn(messagesSection()).elements()).toHaveLength(0);

		await openSection('Contract');
		await expect.element(contractRegion().getByRole('button', { name: 'Send Contract' })).toBeVisible();
		expect(inviteIn(contractRegion()).elements()).toHaveLength(0);
	});
});

const line = (name: RegExp) => testPage.getByRole('link', { name });
const openMore = async () => {
	await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
};

describe('the section list (#3022)', () => {
	beforeEach(() => {
		apiFetchWithSession.mockReset();
	});

	it('names an unflagged line by its section alone', async () => {
		await renderWithFixtureResponder();

		await openMore();
		await expect.element(line(/^Kind of care/)).toBeVisible();
		await expect.element(line(/^Care Plan/)).toBeVisible();
	});
});
