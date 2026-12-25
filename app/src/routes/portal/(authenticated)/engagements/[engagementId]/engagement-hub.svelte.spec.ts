import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import Hub from './+page.svelte';
import '#lib/styles/app.css';
import { toApiResponder, toPageState } from '../../../../routeFixture.js';
import { asSharedWith, askableDays, createdAt, detail, fixture, hours, practiceName, sharedDetail, visits } from './page.fixture.js';
import { isEngagementReadNew, noteEngagementRead } from '#lib/portalEngagementRead.js';
import { pictureAddress } from '#lib/personPictures.svelte.js';
import { engagementLabel } from '#lib/clientRegister.js';
import { pageState } from '#testing/routePage.js';
import { inReaderZone } from '#lib/testZone.js';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The Engagement this screen shows, and the `page` it reads, both come
 * from the route's own fixture (#596) -- so the screen this spec asserts
 * on and the screen the continuum sweep measures are one description.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
const invalidate = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('$app/navigation', () => ({ invalidate }));

function jsonResponse(body: unknown) {
	return { ok: true, json: () => Promise.resolve(body) } as Response;
}

// The activity and visits reads share this one mock, branched by path -- a
// blanket single response would hand either list loader the detail body
// instead of a { items, hasMore } page.
function mockFetch(body: unknown, activityItems: unknown[] = [], visitItems: unknown[] = visits) {
	pageState.data = { ...pageState.data, ...(body as Record<string, unknown>) };
	apiFetchWithSession.mockImplementation((path: string) => {
		if (path.includes('/activity')) return Promise.resolve(jsonResponse({ items: activityItems, hasMore: false }));
		if (path.includes('/visits')) return Promise.resolve(jsonResponse({ items: visitItems, hasMore: false }));
		if (path.includes('/visit-request')) return Promise.resolve(jsonResponse({ canAsk: false, askableDays }));
		if (path.endsWith('/hours')) return Promise.resolve(jsonResponse({ balances: [], ended: false, visits: [] }));
		return Promise.resolve(jsonResponse(body));
	});
}

/** One of the two list reads refusing rather than answering, which no list
 * content can express: the named read fails, the other list answers empty. */
function mockRefusedList(failingPath: '/activity' | '/visits', refusal: string) {
	pageState.data = { ...pageState.data, ...detail };
	apiFetchWithSession.mockImplementation((path: string) => {
		if (path.includes(failingPath))
			return Promise.resolve({ ok: false, text: () => Promise.resolve(refusal) } as Response);
		if (path.includes('/visit-request')) return Promise.resolve(jsonResponse({ canAsk: false, askableDays }));
		if (path.endsWith('/hours')) return Promise.resolve(jsonResponse({ balances: [], ended: false, visits: [] }));
		if (path.includes('/activity') || path.includes('/visits'))
			return Promise.resolve(jsonResponse({ items: [], hasMore: false }));
		return Promise.resolve(jsonResponse(detail));
	});
}

/** The happy path is the fixture answering every read itself, which is also
 * what the continuum sweep installs. A state the fixture does not hold is a
 * spread of `detail` passed as `record`. */
async function setupHub({ record }: { record?: unknown } = {}) {
	if (record === undefined) {
		Object.assign(pageState, toPageState(fixture));
		apiFetchWithSession.mockImplementation(toApiResponder(fixture));
	} else {
		mockFetch(record);
	}
	await render(Hub);
}

describe('Client portal Engagement hub', () => {
	it('shows her care in the order a tired person needs it', async () => {
		await setupHub({ record: { ...detail, contract: { status: 'sent' } } });

		await expect.element(page.getByRole('heading', { name: 'Needs you' })).toBeVisible();
		const headings = page
			.getByRole('heading', { level: 2 })
			.all()
			.map((heading) => heading.element().textContent.trim());
		expect(headings).toEqual(['Needs you', 'Next visit', 'Your doulas', 'Visits']);
	});

	it('gives the number for urgent calls and when to call it, beside Send a message (#3933)', async () => {
		await setupHub();

		await expect
			.element(page.getByRole('link', { name: 'Call (585) 555-0142' }))
			.toHaveAttribute('href', `tel:${detail.urgentCallPhone}`);
		await expect.element(page.getByText(detail.urgentCallLine)).toBeVisible();
	});

	it('gives 911 alone where the Practice set no number (#4241)', async () => {
		await setupHub({ record: { ...detail, urgentCallPhone: undefined, urgentCallLine: undefined } });

		await expect.element(page.getByRole('link', { name: 'In an emergency, call 911' })).toHaveAttribute('href', 'tel:911');
		expect(page.getByText(/urgent/).elements()).toHaveLength(0);
	});

	it('gives 911 after a loss and once care has ended (#4241)', async () => {
		await setupHub({ record: { ...detail, careEnded: true, urgentCallLine: undefined } });

		await expect.element(page.getByText('Care ended')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'In an emergency, call 911' })).toHaveAttribute('href', 'tel:911');
	});

	it('says who pays only when the read carries a confirmed Payer (#3466)', async () => {
		await setupHub({ record: { ...detail, paidBy: 'New York Medicaid' } });
		await expect.element(page.getByText('Paid by New York Medicaid', { exact: true })).toBeVisible();
	});

	it('says nothing about who pays when the read carries none (#3466)', async () => {
		await setupHub();
		await expect.element(page.getByRole('heading', { name: 'Needs you' })).toBeVisible();
		await expect.element(page.getByText('Paid by', { exact: false })).not.toBeInTheDocument();
	});

	// #2276: two Engagements at one Practice each name which one they are;
	// one Engagement draws no such line.
	it('names which Engagement this is when she holds two at the Practice (#2276)', async () => {
		const later = '2026-10-28T15:00:00Z';
		const labels: string[] = [];
		for (const started of [createdAt, later]) {
			pageState.data = { ...pageState.data, createdAt: started };
			mockFetch({ ...detail, isOneOfSeveral: true });
			const screen = await render(Hub);
			const label = engagementLabel({ practiceName, createdAt: started }, 'America/New_York');
			await expect.element(page.getByText(label, { exact: true })).toBeVisible();
			labels.push(label);
			await screen.unmount();
		}
		pageState.data = { ...pageState.data, createdAt };
		expect(labels[0]).not.toBe(labels[1]);
	});

	it('draws no Engagement line when she holds one (#2276)', async () => {
		await setupHub();

		await expect.element(page.getByRole('heading', { name: 'Next visit' })).toBeVisible();
		await expect
			.element(page.getByText(engagementLabel({ practiceName, createdAt }, 'America/New_York'), { exact: true }))
			.not.toBeInTheDocument();
	});

	it('titles the tab with the same distinguishing label the switcher uses (#310)', async () => {
		await setupHub();

		await expect.element(page.getByRole('heading', { name: 'Next visit' })).toBeVisible();
		expect(document.title).toContain(engagementLabel({ practiceName, createdAt }, 'America/New_York'));
	});

	it('names the next visit: the doula and when', async () => {
		await setupHub();

		await expect.element(page.getByText('Thu Feb 18, 2:00pm')).toBeVisible();
		await expect.element(page.getByText(defined(visits[0]).doulaName, { exact: true }).first()).toBeVisible();
	});

	it('draws no Next visit when nothing is booked (CB-G5)', async () => {
		mockFetch(detail, [], []);
		await render(Hub);

		await expect.element(page.getByRole('heading', { name: 'Next visit' })).not.toBeInTheDocument();
	});

	it('leads with more hours to agree to, linked to them (#4284)', async () => {
		const waitingHours = { id: 'added-1', state: 'waiting' as const, minutes: 600, amountCents: 45_000, added: { at: '2026-12-22T15:00:00Z', by: '' }, terms: [] };
		await setupHub({ record: { ...detail, contract: { status: 'signed', waitingHours } } });

		await expect.element(page.getByText('10 more hours')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Read and agree' })).toHaveAttribute('href', '/portal/engagements/engagement-1/more-hours');
	});

	// A Contract waiting for her signature is a need, linked to its page.
	it('leads with a contract to sign, linked to it', async () => {
		await setupHub({ record: { ...detail, contract: { status: 'sent' } } });

		await expect
			.element(page.getByRole('link', { name: 'Sign your contract' }))
			.toHaveAttribute('href', '/portal/engagements/engagement-1/contract');
	});

	// #2697: one open Invoice is linked to directly (a Payment Element
	// belongs to one Invoice, #983); several are linked through the list.
	it('leads with the one open invoice, linked straight to it (#2697)', async () => {
		await setupHub({
			record: { ...detail, openInvoiceCount: 1, totalToPayCents: 150_000, onlyOpenInvoiceId: 'invoice-9' }
		});

		await expect.element(page.getByText('$1,500.00')).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Pay this invoice' }))
			.toHaveAttribute('href', `/portal/engagements/${detail.engagementId}/invoices/invoice-9`);
	});

	it('leads with the total and the list when two or more are open (#2697)', async () => {
		await setupHub();

		await expect.element(page.getByText('$3,350.00')).toBeVisible();
		await expect.element(page.getByText('2 invoices')).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'See your invoices' }))
			.toHaveAttribute('href', `/portal/engagements/${detail.engagementId}/invoices`);
	});

	it('draws no needs when nothing waits on her, and no $0 line (#2697)', async () => {
		await setupHub({ record: { ...detail, openInvoiceCount: 0, totalToPayCents: 0 } });

		await expect.element(page.getByRole('heading', { name: 'Next visit' })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Needs you' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('link', { name: 'Invoices, nothing to pay' })).toBeVisible();
	});

	// #2217: once the Practice marks care complete, the page says so. The
	// portal never carries the birth outcome, so after a loss the hub is
	// sent this same shape -- care ended, no due date (#2003).
	it('says care has ended, and no due date', async () => {
		await setupHub({
			record: { ...detail, careEnded: true, dueDate: undefined, openInvoiceCount: 0, totalToPayCents: 0 }
		});

		await expect.element(page.getByText('Care ended', { exact: true })).toBeVisible();
		await expect.element(page.getByText(/due date/i)).not.toBeInTheDocument();
	});

	it('says only that care has ended when nothing is booked (#2217)', async () => {
		mockFetch({ ...detail, careEnded: true, dueDate: undefined }, [], []);
		await render(Hub);

		await expect.element(page.getByText('Care ended', { exact: true })).toBeVisible();
	});

	it('carries a place for her birth plan, her contract and her invoices', async () => {
		await setupHub();

		await expect
			.element(page.getByRole('link', { name: 'Birth plan, read Aug 20' }))
			.toHaveAttribute('href', '/portal/engagements/engagement-1/birth-plan');
		await expect
			.element(page.getByRole('link', { name: 'Contract, signed Aug 14' }))
			.toHaveAttribute('href', '/portal/engagements/engagement-1/contract');
		await expect
			.element(page.getByRole('link', { name: 'Invoices', exact: true }))
			.toHaveAttribute('href', '/portal/engagements/engagement-1/invoices');
	});

	it('reaches her doula by the messages page, showing the last thing said', async () => {
		await setupHub();

		await expect
			.element(page.getByRole('link', { name: 'Send a message' }))
			.toHaveAttribute('href', '/portal/engagements/engagement-1/messages');
		await expect.element(page.getByText(`${detail.lastMessage.senderName}: ${detail.lastMessage.body}`)).toBeVisible();
	});

	it('lists every doula on her care by name, and says nothing of who covers (#3932)', async () => {
		await setupHub();

		const list = page.getByRole('list').filter({ hasText: 'Priya Raman', hasNotText: 'hours' }).first();
		await expect.element(list).toBeVisible();
		const names = list.getByRole('listitem').all().map((item) => item.element().textContent.trim());
		expect(names).toEqual(detail.doulas.map((doula) => doula.name));
		expect(document.body.textContent).not.toMatch(/primary|backup|on call/i);
	});

	it("draws a doula's picture where there is one (#3932)", async () => {
		await setupHub({ record: { ...detail, doulas: [{ name: 'Priya Raman', picture: 'version-1' }] } });

		await expect.element(page.getByRole('heading', { name: 'Your doula', exact: true })).toBeVisible();
		expect(pictureAddress('version-1')).toContain('/engagements/engagement-1/doula-pictures/version-1');
	});

	it('heads one doula as one, with no message yet and no birth plan offered (#3932)', async () => {
		await setupHub({
			record: { ...detail, doulas: [{ name: 'Priya Raman' }], lastMessage: undefined, offersBirthPlan: false, birthPlan: undefined }
		});

		await expect.element(page.getByRole('heading', { name: 'Your doula', exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Send a message' })).toBeVisible();
	});

	it('keeps the way to write when nobody is on her care (#3932)', async () => {
		mockFetch({ ...detail, doulas: [] }, [], []);
		await render(Hub);

		await expect.element(page.getByRole('heading', { name: 'Messages' })).toBeVisible();
		await expect.element(page.getByText(detail.lastMessage.senderName, { exact: true })).toBeVisible();
		await expect.element(page.getByText(detail.lastMessage.body, { exact: true })).toBeVisible();
	});

	it('offers no contract line before one is sent', async () => {
		await setupHub({ record: { ...detail, contract: undefined } });

		await expect.element(page.getByRole('heading', { name: 'Next visit' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: /contract/i })).not.toBeInTheDocument();
	});

	it('mentions no birth plan when the Engagement does not call for one (#311)', async () => {
		await setupHub({ record: { ...detail, offersBirthPlan: false, birthPlan: undefined } });

		await expect.element(page.getByRole('link', { name: 'Contract, signed Aug 14' })).toBeVisible();
		await expect.element(page.getByText(/birth plan/i)).not.toBeInTheDocument();
	});

	it('names a voided contract, and nothing about what is owed', async () => {
		await setupHub({ record: { ...detail, offersBirthPlan: false, contract: { status: 'voided' } } });

		await expect.element(page.getByRole('link', { name: 'Contract, no longer active' })).toBeVisible();
	});
});

/*
 * #296: the heading is a literal that consults nothing, so it is the same
 * words across every Engagement state the DTO can be in, including the
 * shape a Client comes back to after a loss.
 */
describe("the hub's heading (#296)", () => {
	const records = [
		{ name: 'an Engagement in intake', detail: { ...detail, status: 'intake' } },
		{ name: 'an active Engagement', detail: { ...detail, status: 'active' } },
		{ name: 'a completed Engagement', detail: { ...detail, status: 'completed' } },
		{ name: 'a Client returning after a loss', detail: { ...detail, status: 'completed', dueDate: undefined } }
	];

	it('names the page with the register\'s own word, and greets nobody', async () => {
		mockFetch(detail);
		await render(Hub);

		await expect.element(page.getByRole('heading', { name: 'Your care', level: 1 })).toBeVisible();
		expect(page.getByRole('heading', { level: 1 }).all()).toHaveLength(1);
		await expect.element(page.getByText(/welcome/i)).not.toBeInTheDocument();
		expect(document.title).toContain(practiceName);
	});

	it.each(records)('says the same words to $name', async ({ detail: record }) => {
		mockFetch(record);
		await render(Hub);

		await expect.element(page.getByRole('heading', { name: 'Your care', level: 1 })).toBeVisible();
		await expect.element(page.getByText(/welcome/i)).not.toBeInTheDocument();
	});
});

/** One ledger entry, named by the action whose wording the test is about.
 * The actor is a generic name: portal.ActivityHandler already replaces a
 * staff actor's name before the response reaches the browser. */
function activityEntry(action: string) {
	return {
		subjectKind: 'engagement',
		subjectId: detail.engagementId,
		action,
		actorKind: 'staff',
		actorName: 'Your practice',
		createdAt: new Date().toISOString()
	};
}

/** `activity` is the ledger this screen is handed instead of the fixture's,
 * and `refusal` is the ledger read failing. `container` is returned because
 * a closed `<details>` is outside the accessibility tree (svelte-tests.md
 * case 1). */
async function setupActivity({ activity, refusal }: { activity?: unknown[]; refusal?: string } = {}) {
	if (refusal !== undefined) {
		mockRefusedList('/activity', refusal);
	} else if (activity === undefined) {
		apiFetchWithSession.mockImplementation(toApiResponder(fixture));
	} else {
		mockFetch(detail, activity);
	}
	const { container } = await render(Hub);
	return { container };
}

describe('the Activity disclosure (#486)', () => {
	it('renders closed under its own summary', async () => {
		await page.viewport(1440, 900);

		const { container } = await setupActivity({ activity: [activityEntry('contract_sent')] });

		await expect.element(page.getByText('Everything that has happened')).toBeVisible();
		expect(container.querySelector(':scope details')!.hasAttribute('open')).toBe(false);

		await page.getByText('Everything that has happened').click();
		expect(container.querySelector(':scope details')!.hasAttribute('open')).toBe(true);
		const log = page.elementLocator(container.querySelector(':scope details')!);
		await expect.element(log.getByText('Your contract was sent to you.')).toBeVisible();
		await expect.element(log.getByText('Your practice')).toBeVisible();
	});

	// The sweep waits on the fixture's `readyText`, then for the reads to go
	// quiet (#885); the rows must be rendered by then, or it passes over an
	// empty ledger.
	it("has the ledger's rows rendered by the time the sweep's own signal is met", async () => {
		const { container } = await setupActivity();
		await expect.element(page.getByRole('heading', { name: fixture.readyText, level: 1 })).toBeVisible();

		await vi.waitFor(() =>
			expect(container.querySelector(':scope details')?.textContent ?? '').toContain(
				'A payment recorded earlier was reversed.'
			)
		);
	});

	it("speaks the Client register, not the write side's action name", async () => {
		const { container } = await setupActivity({ activity: [activityEntry('birth_plan_edited')] });

		await page.getByText('Everything that has happened').click();
		const log = page.elementLocator(container.querySelector(':scope details')!);
		await expect.element(log.getByText('Your birth plan was updated.')).toBeVisible();
		expect(container.querySelector(':scope details')!.textContent).not.toContain('Plan instance edited');
	});

	it('says so when the ledger cannot be read', async () => {
		await setupActivity({ refusal: 'nope' });

		await expect.element(page.getByText('nope')).toBeVisible();
	});

	it('shows a failed ledger read as its error, never as nothing having happened', async () => {
		const { container } = await setupActivity({ refusal: 'nope' });

		await expect.element(page.getByText('nope')).toBeVisible();
		expect(container.textContent).not.toContain('Nothing has happened yet.');
	});
});

/** The visits block's setup: the fixture's two Visits are the happy path;
 * `refusal` is the read failing. */
async function setupVisits({ items = visits, refusal }: { items?: unknown[]; refusal?: string } = {}) {
	if (refusal === undefined) {
		mockFetch(detail, [], items);
	} else {
		mockRefusedList('/visits', refusal);
	}
	await render(Hub);
}

describe('Visits (#478)', () => {
	// The Practice is in New York; the Client is named to be in Tokyo, ahead of it by 13 or 14 hours.
	inReaderZone('Asia/Tokyo');

	it('reads the next visit by weekday and clock, and a past one by its day alone', async () => {
		await page.viewport(1440, 900);

		await setupVisits();

		// 19:00Z is 2:00pm in New York, though 4:00am the next day where
		// this Client's browser is.
		await expect.element(page.getByText('Thu Feb 18, 2:00pm')).toBeVisible();
		await expect.element(page.getByText('Aug 18, 2026')).toBeVisible();
		expect(page.getByText(/\w{3} Aug 18|Aug 18, \d{4}, \d/).elements()).toHaveLength(0);
		await expect.element(page.getByText(defined(visits[1]).doulaName, { exact: true }).last()).toBeVisible();
	});

	// CB-G5: a Visit's type is staff-only, and naming a bereavement Visit
	// `postpartum` in Nadia's own portal is the mistake this surface exists
	// not to repeat.
	it('names no Visit type, even if the response carries one', async () => {
		await setupVisits({ items: [{ ...visits[0], type: 'postpartum' }] });

		await expect.element(page.getByRole('heading', { name: 'Next visit' })).toBeVisible();
		await expect.element(page.getByText(/prenatal|postpartum/i)).not.toBeInTheDocument();
	});

	it('draws no Visits list when nothing else is booked', async () => {
		await setupVisits({ items: [] });

		await expect.element(page.getByRole('heading', { name: 'Next visit' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('heading', { name: 'Visits' })).not.toBeInTheDocument();
		await expect.element(page.getByText(/will be|soon|shortly|coming up/i)).not.toBeInTheDocument();
	});

	it('says so when the visits cannot be read, never as nobody coming', async () => {
		await setupVisits({ refusal: 'no visits for you' });

		await expect.element(page.getByText('no visits for you')).toBeVisible();
	});

	// The next Visit is the answer both journeys came for, so the soonest
	// scheduled one is the card and a later one is in the list under it.
	it('puts the soonest scheduled Visit in the card and a later one in the list', async () => {
		await page.viewport(1440, 900);
		const later = { ...visits[0], visitId: 'visit-later', scheduledAt: '2027-04-20T15:00:00Z' };

		await setupVisits({ items: [later, ...visits] });

		await expect.element(page.getByText('Thu Feb 18, 2:00pm')).toBeVisible();
		await expect.element(page.getByText('Tue Apr 20, 11:00am')).toBeVisible();
	});

	it('says who is coming is to be confirmed where the doula was taken off (#2596)', async () => {
		const later = { ...visits[0], visitId: 'visit-later', scheduledAt: '2027-04-20T15:00:00Z', doulaName: '' };

		await setupVisits({ items: [later, ...visits] });

		await expect.element(page.getByText('To be confirmed', { exact: true })).toBeVisible();
	});

	it('says when a Visit ends, on the card and in the list (#3935)', async () => {
		await page.viewport(1440, 900);
		const night = { ...visits[0], visitId: 'visit-night', scheduledAt: '2027-02-19T03:00:00Z', scheduledEndAt: '2027-02-19T11:00:00Z' };
		const later = { ...visits[0], visitId: 'visit-later', scheduledAt: '2027-04-20T15:00:00Z', scheduledEndAt: '2027-04-20T17:00:00Z' };

		await setupVisits({ items: [later, night] });

		await expect.element(page.getByText('Thu Feb 18, 10:00pm to Fri 6:00am')).toBeVisible();
		await expect.element(page.getByText('Tue Apr 20, 11:00am to 1:00pm')).toBeVisible();
	});

	it("says once, in the Practice's name, which zone the times are in, to a Client in another (#2872)", async () => {
		await setupVisits();

		const note = `Times are in Eastern Time, the time zone ${practiceName} works in.`;
		await expect.element(page.getByText(note)).toBeVisible();
		expect(page.getByText(note).elements()).toHaveLength(1);
	});
});

describe('Visits, for a Client in the Practice zone (#2872)', () => {
	inReaderZone('America/New_York');

	it('reads the same times and adds no line about the zone', async () => {
		await setupVisits();

		await expect.element(page.getByText('Thu Feb 18, 2:00pm')).toBeVisible();
		expect(page.getByText(/Times are in/).elements()).toHaveLength(0);
	});
});

// #2003, as #293 decided: after a loss the BFF leaves out the due date and
// offers no Birth Plan, and no Engagement carries a care phase.
describe('the hub after a loss (#2003)', () => {
	it('shows no care phase, no due date and no birth plan, and still the next visit', async () => {
		await setupHub({ record: { ...detail, dueDate: undefined, offersBirthPlan: false, birthPlan: undefined } });

		await expect.element(page.getByRole('heading', { name: 'Your care', level: 1 })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Next visit' })).toBeVisible();
		await expect.element(page.getByText('Status')).not.toBeInTheDocument();
		await expect.element(page.getByText(/due date/i)).not.toBeInTheDocument();
		await expect.element(page.getByText('Mar 1, 2027')).not.toBeInTheDocument();
		await expect.element(page.getByText(/birth plan/i)).not.toBeInTheDocument();
	});
});

/** The fixture answers every read, but the Visits read is held open until
 * the test lets it go. */
async function setupHeldVisits() {
	const held = Promise.withResolvers<Response>();
	const answer = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string) => (path.includes('/visits') ? held.promise : answer(path)));
	await render(Hub);
	return { release: () => held.resolve(jsonResponse({ items: visits, hasMore: false })) };
}

// #2218: until her Visits have answered, the page does not know whether
// anybody is coming, so it says neither "nobody" line.
describe('the hub while her Visits are loading (#2218)', () => {
	it('says nobody is coming only once the Visits have answered', async () => {
		const { release } = await setupHeldVisits();

		await expect.element(page.getByRole('status', { name: 'Loading your care' })).toBeVisible();

		release();

		await expect.element(page.getByText('Thu Feb 18, 2:00pm')).toBeVisible();
	});
});

function engagementReads() {
	return apiFetchWithSession.mock.calls.filter(([path]) => path === `/api/portal/engagements/${detail.engagementId}`);
}

/** The hub reached from another of the Engagement's pages: the layout holds
 * the fixture's record, and the service answers `record` (or `status`). */
async function setupReturn(record: unknown, status = 200) {
	invalidate.mockClear();
	apiFetchWithSession.mockClear();
	isEngagementReadNew();
	Object.assign(pageState, toPageState(fixture));
	const answer = toApiResponder(fixture);
	apiFetchWithSession.mockImplementation((path: string) =>
		path.endsWith(detail.engagementId) ? Promise.resolve(Response.json(record, { status })) : answer(path)
	);
	await render(Hub);
}

describe('Client portal Engagement hub, the Engagement read (#2587)', () => {
	// The layout's load already read the Engagement; the hub draws from
	// page.data and asks for the lists only.
	it('does not read the Engagement itself', async () => {
		noteEngagementRead();
		apiFetchWithSession.mockClear();
		await setupHub();

		await expect.element(page.getByRole('heading', { name: 'Next visit' })).toBeVisible();
		expect(engagementReads()).toHaveLength(0);
	});

	// Invalidating the layout would make a link pressed meanwhile wait for it.
	it('reads the Engagement itself, and leaves the layout alone, when the layout has not since it last drew', async () => {
		await setupReturn({ ...detail, totalToPayCents: 12_300 });

		await expect.element(page.getByText('$123.00').first()).toBeVisible();
		expect(engagementReads()).toHaveLength(1);
		expect(invalidate).not.toHaveBeenCalled();
	});

	it('has the layout read again when the answer changes what the other pages take from it', async () => {
		await setupReturn({ ...detail, offersBirthPlan: false, birthPlan: undefined });

		await expect.element(page.getByRole('heading', { name: 'Next visit' })).toBeVisible();
		expect(invalidate).toHaveBeenCalledWith('portal:engagement');
	});

	it('leaves a refusal to the layout, and a failure to the page', async () => {
		await setupReturn(detail, 404);
		await vi.waitFor(() => expect(invalidate).toHaveBeenCalledWith('portal:engagement'));

		await setupReturn(detail, 500);
		await expect.element(page.getByRole('alert').last()).toBeVisible();
		expect(invalidate).not.toHaveBeenCalled();
	});
});

async function setupShared(change: Partial<typeof sharedDetail> = {}, fresh: Partial<typeof sharedDetail> = {}) {
	const shared = { ...fixture, ...asSharedWith };
	const read = { ...sharedDetail, ...change };
	Object.assign(pageState, toPageState({ ...shared, pageData: { ...asSharedWith.pageData, ...read } }));
	invalidate.mockClear();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path: string) =>
		Promise.resolve(jsonResponse(path.includes('/visits') ? { items: visits, hasMore: false } : { ...read, ...fresh }))
	);
	await render(Hub);
	await expect.element(page.getByRole('heading', { name: 'Next visit' })).toBeVisible();
}

describe('the hub, as a person the care is shared with (#4243, ADR-0083)', () => {
	it('names whose care it is, with the visits, the doulas, the urgent number and the birth plan', async () => {
		await setupShared();

		await expect.element(page.getByRole('heading', { level: 1, name: "Anne-Marie's care" })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Doulas', exact: true })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Call (585) 555-0142' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Birth plan, ready to read' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Send a message' })).toBeVisible();
	});

	it('draws no contract, invoice, request, list or activity, and asks the BFF for none', async () => {
		await setupShared();

		expect(page.getByRole('link', { name: /contract|invoice/i }).elements()).toHaveLength(0);
		expect(page.getByRole('heading', { name: 'Needs you' }).elements()).toHaveLength(0);
		expect(page.getByRole('button', { name: 'Ask for a visit' }).elements()).toHaveLength(0);
		expect(page.getByText('Everything that has happened').elements()).toHaveLength(0);
		const asked = apiFetchWithSession.mock.calls.map(([path]) => path.split('?', 1)[0]);
		expect(new Set(asked)).toEqual(new Set(['', '/visits', '/hours'].map((read) => `/api/portal/engagements/engagement-1${read}`)));
	});

	it('offers no message and no empty card where neither is shared', async () => {
		await setupShared({
			supportAccess: { ...sharedDetail.supportAccess, seesMessages: false },
			offersBirthPlan: false,
			urgentCallPhone: undefined
		});

		await expect.element(page.getByRole('link', { name: 'In an emergency, call 911' })).toBeVisible();
		expect(page.getByRole('link', { name: 'Send a message' }).elements()).toHaveLength(0);
		expect(page.getByRole('region', { name: "Anne-Marie's care" }).elements()).toHaveLength(0);
	});

	it('reads the layout again when messages were taken back meanwhile', async () => {
		await setupShared({}, { supportAccess: { ...sharedDetail.supportAccess, seesMessages: false } });

		await expect.poll(() => invalidate.mock.calls.length).toBe(1);
	});
});

describe('Pick your doula (#4289)', () => {
	const lena = { id: 'o1', name: 'Lena Vasquez', isPicked: false, isAvailable: true };
	const imani = { id: 'o2', name: 'Imani Brooks', picture: 'imani-v1', isPicked: false, isAvailable: true };

	function mockPick(after: unknown, refusal?: string) {
		Object.assign(pageState, toPageState(fixture));
		mockFetch({ ...detail, doulaPick: { doulas: [lena, imani] } });
		const read = defined(apiFetchWithSession.getMockImplementation());
		noteEngagementRead();
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (!path.endsWith('/doula-pick')) return path.endsWith('/engagement-1') ? Promise.resolve(after as Response) : read(path, init);
			return Promise.resolve(
				refusal ? Response.json({ message: refusal, code: 'CONFLICT' }, { status: 409 }) : new Response(undefined, { status: 204 })
			);
		});
	}

	it('keeps the pick and says who was picked', async () => {
		mockPick(jsonResponse({ ...detail, doulaPick: { doulas: [{ ...lena, isPicked: true }, imani] } }));
		await render(Hub);
		await page.getByRole('button', { name: 'Pick Lena Vasquez' }).click();
		await expect.element(page.getByRole('heading', { name: 'You picked Lena' })).toHaveFocus();
		expect(page.getByRole('alert').elements()).toHaveLength(0);
		expect(pictureAddress('imani-v1')).toContain('/doula-pictures/imani-v1');
	});

	it('says a refusal beside what is now true', async () => {
		mockPick(jsonResponse({ ...detail, doulaPick: { doulas: [imani] } }), 'This doula is not available.');
		await render(Hub);
		await page.getByRole('button', { name: 'Pick Lena Vasquez' }).click();
		await expect.element(page.getByText('This doula is not available.')).toBeVisible();
		expect(page.getByRole('button', { name: 'Pick Lena Vasquez' }).elements()).toHaveLength(0);
	});

	it.each([
		['the refusal', 'This doula is not available.', 'This doula is not available.'],
		["the read's own failure", undefined, SERVICE_PROBLEM]
	])('says %s when the care cannot be read again', async (_name, refusal, words) => {
		mockPick(Response.json({ message: 'The service is down' }, { status: 500 }), refusal);
		await render(Hub);
		await page.getByRole('button', { name: 'Pick Lena Vasquez' }).click();
		await expect.element(page.getByText(words)).toBeVisible();
	});

	it('is not there for a person the care is shared with, or with nobody to pick', async () => {
		mockFetch({ ...sharedDetail, doulaPick: { doulas: [lena] } });
		noteEngagementRead();
		await render(Hub);
		await expect.element(page.getByRole('heading', { level: 1 })).toBeVisible();
		expect(page.getByText('Pick your doula').elements()).toHaveLength(0);
	});
});

async function setupHours(answer: () => Response, variant: Partial<typeof asSharedWith> = {}) {
	const shown = { ...fixture, ...variant };
	Object.assign(pageState, toPageState(shown));
	const respond = toApiResponder(shown);
	apiFetchWithSession.mockImplementation((path: string) => (path.endsWith('/hours') ? Promise.resolve(answer()) : respond(path)));
	await render(Hub);
}

describe('the hub\'s hours (#4283)', () => {
	it('shows the Client hours left and over, and each visit once, with the hours it used', async () => {
		await setupHub();

		await expect.element(page.getByRole('heading', { name: 'Your hours' })).toBeVisible();
		await expect.element(page.getByText('9.5 hours left')).toBeVisible();
		await expect.element(page.getByText('2 hours over')).toBeVisible();
		await expect.element(page.getByText('20 hours in your contract')).toBeVisible();
		const rows = page.getByRole('listitem').filter({ hasText: /Aug 18, 2026|No date/ });
		await expect.element(rows.nth(0)).toHaveTextContent('26 hours overnight Aug 18, 2026 Priya Raman');
		await expect.element(rows.nth(1)).toHaveTextContent('10.5 hours No date Marguerite Ashworth-Delacroix-Whitfield');
		expect(rows.elements()).toHaveLength(2);
	});

	it('shows a person the care is shared with the same hours, as the Client\'s and not theirs', async () => {
		await setupHours(() => jsonResponse(hours), asSharedWith);

		await expect.element(page.getByRole('heading', { name: 'Hours', exact: true })).toBeVisible();
		await expect.element(page.getByText('20 hours in all')).toBeVisible();
		await expect.element(page.getByText('26 hours overnight')).toBeVisible();
	});

	it('says unused once care has ended, and a visit that used no hours as before', async () => {
		await setupHours(() => jsonResponse({ ...hours, balances: hours.balances.slice(0, 1), ended: true, visits: [] }));

		await expect.element(page.getByText('9.5 hours unused')).toBeVisible();
		await expect.element(page.getByRole('listitem').filter({ hasText: 'Aug 18, 2026' })).toHaveTextContent(/^\s*Aug 18, 2026 Priya Raman$/);
	});

	it('says the hours could not be read, and keeps the rest', async () => {
		await setupHours(() => ({ ok: false, text: () => Promise.resolve('the hours are down') }) as Response);

		await expect.element(page.getByText('the hours are down')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Next visit' })).toBeVisible();
	});
});
