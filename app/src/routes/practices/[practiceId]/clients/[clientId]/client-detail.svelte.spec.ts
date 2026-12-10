import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { ClientDetail, HistoryEntry } from '#lib/clientDetail.js';
import type { EraseEligibility } from '#lib/clientErasure.js';
import { formatActivityTimestamp, formatCalendarDay } from '#lib/dates.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
// DataTable's frame needs stack-l's display:block default (primitives.css)
// to work as a container-query context -- see DataTable.svelte.spec.ts. This
// route's RecordDetail also needs the primitives registered, not just their
// CSS: <center-l max="none"> only lifts the default var(--measure) cap via
// the custom element's own attribute handling, and an unregistered
// center-l never runs it, leaving every DataTable narrower than its floor.
import '#lib/styles/app.css';
import { gotoWithOutcome } from '#lib/outcome.js';
import { holdClientsName } from '#lib/clientsReturn.js';
import Page from './+page.svelte';
import { goto, pageState } from '#testing/routePage.js';
import { toPageState } from '../../../../routeFixture.js';
import { detail as baseDetail, fixture } from './page.fixture.js';
import { firstName } from '#lib/personName.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The Client this hub shows, and the `page` it reads, both come from the
 * route's own fixture (#596) -- so what this spec asserts on and what the
 * continuum sweep measures are one description. `vi.mock` is hoisted
 * above every import, so `pageState` is declared empty and filled from
 * the fixture once the imports have run. Same installation, through the
 * same `toPageState`, as `route-continuum.svelte.spec.ts`.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));

const navigation = vi.hoisted(() => ({
	afterNavigate: undefined as ((navigation: { from: { url: URL } | undefined }) => void) | undefined
}));
vi.mock('$app/navigation', async () => ({
	...(await import('#testing/routePage.js')),
	afterNavigate: (callback: (navigation: { from: { url: URL } | undefined }) => void) => {
		navigation.afterNavigate = callback;
	}
}));

const { practiceId, clientId } = fixture.params;
// The heading names her in full (`fixture.readyText`); each line under
// it, by her first name (the brief's Voice rule 2, #2115).
const first = firstName(baseDetail);
// The generated `data` prop merges practices/[practiceId]/+layout.ts's
// `session` (#835) into +page.ts's own ContractorGate, the way SvelteKit
// really does at runtime -- this route never reads it, but rendering the
// component directly still needs the full merged shape.
const sessionStub = {
	practiceId,
	staffId: 'staff-1',
	practiceName: 'Riverside Doula Collective',
	roles: [],
	isContractor: false,
	timezone: 'America/New_York'
};
// What the section of the Practice's own questions says while it holds
// none (#2142).
const emptyQuestionsText = `${sessionStub.practiceName} has not added any questions of its own yet.`;
// The fixture's address and phone number as the record reads them
// (#2147): an empty addressLine2 leaves no bare comma, no comma comes
// before the ZIP code, and "585-555-0101" reads in the one US form.
const address = '100 Highland Ave, Rochester, NY 14620';
const phone = '(585) 555-0101';

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
});

/**
 * Every row's Change on the page, keyed on what it changes (#2048). Each
 * is a link named "Change", told apart only by the visually-hidden text
 * its `aria-describedby` points at -- an accessible description, which no
 * locator queries by -- so this reads it off the DOM: the first of
 * `svelte-tests.md`'s three `querySelector` cases, identical role and
 * name.
 */
function changeHrefs(): Map<string, string> {
	const links = [...document.querySelectorAll('a')].filter((link) => link.textContent?.trim() === 'Change');
	return new Map(
		links.map((link) => [
			document.querySelector(`#${CSS.escape(link.getAttribute('aria-describedby') ?? '')}`)?.textContent ?? '',
			link.getAttribute('href') ?? ''
		])
	);
}

interface SetupOptions {
	overrides?: Partial<ClientDetail>;
	roles?: string[];
	/** The signed-in Staff member's own id, as `/api/staff/session` would
	 * report it -- defaults to somebody who made no Request on this
	 * Client, so the Withdraw button stays absent unless a test opts a
	 * specific requester in. */
	sessionStaffId?: string;
	/** `/api/staff/session`'s own response, when a test needs it to fail
	 * rather than to name somebody. */
	sessionOk?: boolean;
	/** Makes the session read reject outright -- a network failure rather
	 * than a refusal, which nothing awaits and so must not escape as an
	 * unhandled rejection. */
	sessionThrows?: boolean;
	/** `+page.ts`'s own load result (#465) -- defaults to a non-contractor
	 * so existing tests, which render the route directly without going
	 * through SvelteKit's load cycle, keep seeing "Start new work with". */
	isContractor?: boolean;
	/** `+page.ts`'s isOwner (#691) -- defaults to false so existing tests
	 * keep seeing no erase control. */
	isOwner?: boolean;
	/**
	 * #1532: the session has no second factor, so erasing waits for one.
	 */
	hasSecondFactor?: boolean;
	/** `EraseEligibilityHandler`'s own response, read only when isOwner --
	 * defaults to nothing standing in the way. */
	eligibility?: EraseEligibility;
	/** Makes the eligibility read itself refuse, rather than answer --
	 * a 403 a stale page still let through. */
	eligibilityStatus?: number;
	/** `EraseHandler`'s own response to a POST -- read only once the
	 * confirmation is submitted. */
	eraseResponse?: unknown;
	eraseStatus?: number;
}

// Three endpoints now share one mocked fetcher (#504's session read and
// #691's eligibility/erase reads join the existing detail read), so
// setup() dispatches on the path (and, for the shared erasure path, the
// method) and hands back a fresh Response per call -- one shared Response
// object would have its body consumed by the first .json()/.text() and
// throw on the second.
async function setup({
	overrides = {},
	sessionStaffId = 'nobody',
	sessionOk = true,
	sessionThrows = false,
	isContractor = false,
	isOwner = false,
	roles = [],
	hasSecondFactor = true,
	eligibility = { unsettledInvoices: [] },
	eligibilityStatus = 200,
	eraseResponse = { erasedAt: '2026-04-01T00:00:00Z', stripeCustomersQueued: 0, portalAccountQueued: false },
	eraseStatus = 200
}: SetupOptions = {}) {
	// DataTable's own content floor (#508) stacks it into a <dl> below
	// 46rem, and this file's assertions are about the <table> specifically.
	await testPage.viewport(1440, 900);
	apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
		if (path === '/api/staff/session') {
			if (sessionThrows) return Promise.reject(new Error('network down'));
			return Promise.resolve(sessionOk ? jsonResponse({ staffId: sessionStaffId }) : jsonResponse('signed out', 401));
		}
		if (path === `/api/practices/${practiceId}/clients/${clientId}/erasure`) {
			if (init?.method === 'POST') {
				return Promise.resolve(jsonResponse(eraseResponse, eraseStatus));
			}
			return Promise.resolve(jsonResponse(eligibility, eligibilityStatus));
		}
		return Promise.resolve(jsonResponse({ ...baseDetail, ...overrides }));
	});
	return render(Page, { data: { isContractor, isOwner, hasSecondFactor, session: { ...sessionStub, roles } } });
}

// #1710: a save made on another screen lands here, and says what it did.
describe('the status message after a save that leads here (#1710)', () => {
	it('says what the save did, as a status, before the title, and takes focus once her record loads', async () => {
		goto.mockImplementationOnce(async () => {
			await setup();
		});

		await gotoWithOutcome(fixture.url, "Pat's details saved.");

		const message = testPage.getByRole('status').filter({ hasText: "Pat's details saved." });
		await expect.element(message).toBeVisible();
		await expect.element(message).toHaveFocus();
		const title = testPage.getByRole('heading', { level: 1 }).element();
		expect(message.element().compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('says nothing on a visit no save sent, such as a reload', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		await expect.element(testPage.getByText(/details saved\.$/)).not.toBeInTheDocument();
	});
});

describe('client detail hub', () => {
	it('renders the twelve structural columns fetched by id', async () => {
		await setup();

		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/practices/${practiceId}/clients/${clientId}`);
		await expect.element(testPage.getByRole('heading', { level: 1, name: fixture.readyText })).toBeVisible();
		await expect.element(testPage.getByText(baseDetail.email)).toBeVisible();
		await expect.element(testPage.getByText(phone)).toBeVisible();
		await expect.element(testPage.getByText(address)).toBeVisible();
		// #2008: month-day, as intake and every other screen print a day.
		await expect.element(testPage.getByText(formatCalendarDay(baseDetail.dateOfBirth))).toBeVisible();
		await expect.element(testPage.getByText(baseDetail.dateOfBirth)).not.toBeInTheDocument();
	});

	/*
	 * #2022: the portal-invite state moved here from the Clients list. The
	 * fixture's Client bounced on an address that is still blocked (#785),
	 * so the row names the unblock and offers where it happens.
	 */
	it('shows her portal invite, offering Blocked email addresses while her address is blocked', async () => {
		await setup();

		await expect.element(testPage.getByText('Bounced — unblock the address to invite again')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Blocked email addresses' }))
			.toHaveAttribute('href', `/practices/${practiceId}/settings/blocked-addresses`);
	});

	it.each([
		[undefined, undefined, false, 'Never invited'],
		['invited', 'sent', false, 'Invite sent'],
		['invited', 'bounced', false, 'Bounced — needs re-invite'],
		['invited', 'complained', true, 'Marked as spam (no action needed)'],
		['expired', undefined, false, 'Invite expired — needs re-invite']
	] as const)('reads %s, %s (blocked: %s) as %s, with no link to unblock', async (portalInviteStatus, portalInviteDelivery, emailSuppressed, label) => {
		await setup({ overrides: { portalInviteStatus, portalInviteDelivery, emailSuppressed } });

		await expect.element(testPage.getByText(label)).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Blocked email addresses' })).not.toBeInTheDocument();
	});

	it('titles her record with her full name and names her by her preferred name under it (#2115)', async () => {
		await setup({ overrides: { givenName: 'Rebecca', preferredName: 'Bex', familyName: 'Okafor' } });

		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Bex Okafor' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Who Bex is' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Start new work with Bex', exact: true })).toBeVisible();
	});

	it("groups the structural columns per #432's decision: identity, contact, address", async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { level: 2, name: `Who ${first} is` })).toBeVisible();
		await expect
			.element(testPage.getByRole('heading', { level: 2, name: `How to reach ${first}` }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('heading', { level: 2, name: `Where ${first} lives` }))
			.toBeVisible();
	});

	it('shows every active Practice-defined field, blank or not, and labels an archived one held', async () => {
		await setup({
			overrides: {
				resolvedFields: [
					{ fieldId: 'f1', label: 'Doula notes', type: 'short_text' },
					{ fieldId: 'f2', label: 'Pronouns', type: 'short_text', value: 'she/her' },
					{ fieldId: 'f3', label: 'Old field', type: 'short_text', value: 'kept value', note: 'No longer collected' }
				]
			}
		});

		// `.first()`: the row's Change carries the label again, visually hidden.
		await expect.element(testPage.getByText('Doula notes').first()).toBeVisible();
		await expect.element(testPage.getByText('she/her')).toBeVisible();
		await expect.element(testPage.getByText('kept value', { exact: true })).toBeVisible();
	});

	/*
	 * #2008, as the drawing "Sarah Beck - record, with an archived field"
	 * has it: an answer to a question the Practice no longer asks is set
	 * apart from the current answers -- after them in its section, marked
	 * under its label, with why it has no Change where the Change would be,
	 * and one sentence under the list saying what that means.
	 */
	it('sets an answer the Practice no longer asks apart from the current ones', async () => {
		const { container } = await setup({
			overrides: {
				resolvedFields: [
					{ fieldId: 'f1', label: 'Source', type: 'short_text', value: 'Midwife referral' },
					{ fieldId: 'f2', label: 'Doula on call at booking', type: 'short_text', value: 'Priya Raman', note: 'No longer collected' },
					{ fieldId: 'f3', label: 'Who referred', type: 'short_text', value: 'Rochester Midwifery Group' }
				]
			}
		});

		await expect.element(testPage.getByText('Priya Raman', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('No longer collected')).toBeVisible();
		await expect.element(testPage.getByText('Kept, not collected')).toBeVisible();
		await expect
			.element(
				testPage.getByText(
					`Your Practice stopped asking this question. ${first}'s answer is kept and can be read. It cannot be changed, and it is not asked of a new Client.`
				)
			)
			.toBeVisible();
		// Which row comes after which has no accessible signal (a `<dl>` has
		// no role), so the order of the keys is read off the DOM.
		const keys = [...container.querySelectorAll('dt')].map((node) => node.textContent?.trim() ?? '');
		const archivedAt = keys.findIndex((key) => key.startsWith('Doula on call at booking'));
		expect(archivedAt).toBeGreaterThan(keys.indexOf('Who referred'));
		expect(keys.indexOf('Who referred')).toBeGreaterThan(keys.indexOf('Source'));
	});

	it('says so in the plural under a section with two answers no longer asked', async () => {
		await setup({
			overrides: {
				resolvedFields: [
					{ fieldId: 'f1', label: 'Old one', type: 'short_text', value: 'a', note: 'No longer collected' },
					{ fieldId: 'f2', label: 'Old two', type: 'short_text', value: 'b', note: 'No longer collected' }
				]
			}
		});

		await expect
			.element(
				testPage.getByText(
					`Your Practice stopped asking these questions. ${first}'s answers are kept and can be read. The answers cannot be changed, and the questions are not asked of a new Client.`
				)
			)
			.toBeVisible();
	});

	// #2051: one list per section, so a section's values share one column.
	it('lists the fields of one section together, under its heading', async () => {
		await setup({
			overrides: {
				resolvedFields: [
					{ fieldId: 'f1', label: 'Pronouns', type: 'short_text', value: 'she/her' },
					{ fieldId: 'f2', label: 'Health', type: 'section_header' },
					{ fieldId: 'f3', label: 'Allergies', type: 'short_text', value: 'Peanuts' },
					{ fieldId: 'f4', label: 'Medications', type: 'short_text', value: 'None' }
				]
			}
		});

		const heading = testPage.getByRole('heading', { level: 3, name: 'Health' });
		await expect.element(heading).toBeVisible();
		// Which list a row sits in has no accessible signal (a `<dl>` has no
		// role), so the list after the heading is read off the DOM.
		const list = heading.element().nextElementSibling;
		expect([...(list?.querySelectorAll('dt') ?? [])].map((node) => node.textContent)).toEqual(['Allergies', 'Medications']);
		await expect.element(testPage.getByText('she/her')).toBeVisible();
	});

	it("renders her Engagements identifying each one's kind and status", async () => {
		await setup({
			// The fixture's own history carries a pending birth request, whose
			// row would otherwise also read "Birth" and make the query
			// ambiguous -- cleared here because this test is about the
			// Engagements section, not the History one.
			overrides: {
				engagements: [{ engagementId: 'e1', kind: 'birth', status: 'active', createdAt: '2026-01-01T00:00:00Z' }],
				history: []
			}
		});

		await expect.element(testPage.getByRole('rowheader', { name: 'Birth' })).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'Active' })).toBeVisible();
	});

	// #1511: a new Engagement has no Visit, Contract or Invoice, so no
	// Schedule, Contracts or Invoices row links to it. Its row here does.
	it("links each Engagement's kind to that Engagement's page", async () => {
		await setup({
			overrides: {
				engagements: [{ engagementId: 'e1', kind: 'postpartum', status: 'intake', createdAt: '2026-01-01T00:00:00Z' }],
				history: []
			}
		});

		const link = testPage.getByRole('link', { name: 'Postpartum' });
		await expect.element(link).toBeVisible();
		await expect.element(link).toHaveAttribute('href', '/practices/practice-1/engagements/e1');
	});

	// #2280: the approval is Renata's, at the time she approved, and
	// Priya's asking stays readable beside it.
	it('names who approved a Request and when, and keeps who asked and when', async () => {
		await setup({
			overrides: {
				history: [
					{
						type: 'engagement_request',
						at: '2026-01-02T00:00:00Z',
						engagementRequest: {
							requestId: 'r1',
							kind: 'postpartum',
							state: 'approved',
							requestedBy: 'staff-priya',
							requestedByName: 'Priya Raman',
							requestedAt: '2026-01-02T00:00:00Z',
							decidedBy: 'staff-renata',
							decidedByName: 'Renata Alvarez',
							decidedAt: '2026-01-03T00:00:00Z',
							engagementId: 'e2'
						}
					}
				]
			}
		});

		const approvedRow = testPage.getByRole('row', { name: /Postpartum work approved/ });
		await expect.element(approvedRow.getByRole('cell', { name: 'Renata Alvarez' })).toBeVisible();
		await expect
			.element(approvedRow.getByText(formatActivityTimestamp('2026-01-03T00:00:00Z', 'America/New_York')))
			.toHaveAttribute('datetime', '2026-01-03T00:00:00Z');
		const askedRow = testPage.getByRole('row', { name: /Postpartum work requested/ });
		await expect.element(askedRow.getByRole('cell', { name: 'Priya Raman' })).toBeVisible();
		await expect
			.element(askedRow.getByText(formatActivityTimestamp('2026-01-02T00:00:00Z', 'America/New_York')))
			.toHaveAttribute('datetime', '2026-01-02T00:00:00Z');
	});

	it('shows one "work started" row when the same person asked and approved in one act', async () => {
		await setup({
			overrides: {
				history: [
					{
						type: 'engagement_request',
						at: '2026-01-02T00:00:00Z',
						engagementRequest: {
							requestId: 'r1',
							kind: 'birth',
							state: 'approved',
							requestedBy: 'staff-maya',
							requestedByName: 'Maya Okonkwo',
							requestedAt: '2026-01-02T00:00:00Z',
							decidedBy: 'staff-maya',
							decidedByName: 'Maya Okonkwo',
							decidedAt: '2026-01-02T00:00:00Z',
							engagementId: 'e2'
						}
					}
				]
			}
		});

		const startedRow = testPage.getByRole('row', { name: /Birth work started/ });
		await expect.element(startedRow.getByRole('cell', { name: 'Maya Okonkwo' })).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'Birth work requested' })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('cell', { name: 'Birth work approved' })).not.toBeInTheDocument();
	});

	it('renders client_events and engagement_requests as one merged timeline', async () => {
		await setup({
			overrides: {
				history: [
					{
						type: 'engagement_request',
						at: '2026-01-02T00:00:00Z',
						engagementRequest: {
							requestId: 'r1',
							kind: 'birth',
							state: 'pending',
							requestedBy: 's1',
							requestedByName: 'Jamie Doula',
							requestedAt: '2026-01-02T00:00:00Z'
						}
					},
					{
						type: 'client_event',
						at: '2026-01-01T00:00:00Z',
						clientEvent: {
							eventType: 'created',
							diff: {},
							actorKind: 'staff',
							actorName: 'Sam Admin',
							createdAt: '2026-01-01T00:00:00Z'
						}
					}
				]
			}
		});

		await expect.element(testPage.getByRole('cell', { name: 'Birth work requested' })).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'Jamie Doula' })).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'Record created' })).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'Sam Admin' })).toBeVisible();
		// ADR-0022: the exact instant stays underneath the shared ledger's
		// own relative-or-absolute display string.
		await expect
			.element(testPage.getByText(formatActivityTimestamp('2026-01-02T00:00:00Z', 'America/New_York')).first())
			.toHaveAttribute('datetime', '2026-01-02T00:00:00Z');
		await expect
			.element(testPage.getByText(formatActivityTimestamp('2026-01-01T00:00:00Z', 'America/New_York')).first())
			.toHaveAttribute('datetime', '2026-01-01T00:00:00Z');
	});

	it('says an erased record was erased, and that Stripe is not done yet (ADR-0027)', async () => {
		await setup({
			overrides: {
				standing: 'erased',
				givenName: 'Erased Client',
				familyName: '',
				email: '',
				erasedAt: '2026-03-01T00:00:00Z',
				stripeRedactionEligibleAt: '2026-05-30T00:00:00Z'
			}
		});

		await expect
			.element(testPage.getByText(/This Client's data was erased on request/))
			.toBeVisible();
		await expect
			.element(testPage.getByText(/Payment records at Stripe are redactable from/))
			.toBeVisible();
	});

	it('says nothing about erasure for a Client who has not asked', async () => {
		await setup({});

		await expect.element(testPage.getByText(/was erased on request/)).not.toBeInTheDocument();
	});

	it('does not claim Stripe is outstanding once the redaction has run', async () => {
		await setup({ overrides: { standing: 'erased', erasedAt: '2026-03-01T00:00:00Z' } });

		await expect.element(testPage.getByText(/was erased on request/)).toBeVisible();
		await expect
			.element(testPage.getByText(/redactable from/))
			.not.toBeInTheDocument();
	});

	it('names an erasure as its own act, not another edit (ADR-0027)', async () => {
		await setup({
			overrides: {
				history: [
					{
						type: 'client_event',
						at: '2026-03-01T00:00:00Z',
						clientEvent: {
							eventType: 'erased',
							diff: { contracts: 1, stripeCustomers: 1, portalAccount: true },
							actorKind: 'staff',
							actorName: 'Sam Owner',
							createdAt: '2026-03-01T00:00:00Z'
						}
					},
					{
						type: 'client_event',
						at: '2026-01-01T00:00:00Z',
						clientEvent: {
							eventType: 'updated',
							diff: { erased: true },
							actorKind: 'staff',
							actorName: 'Sam Owner',
							createdAt: '2026-01-01T00:00:00Z'
						}
					}
				]
			}
		});

		await expect.element(testPage.getByRole('cell', { name: 'Data erased on request' })).toBeVisible();
		// The shredded entry that precedes it still reads as the edit it
		// was -- crypto-shredding takes the detail, not the entry.
		await expect.element(testPage.getByRole('cell', { name: 'Record updated' })).toBeVisible();
	});

	// The name itself is the BFF's since #1150 -- ADR-0022's word for the
	// product is spelled in one place, and this screen no longer maps an
	// actor kind to a word of its own. What is still this screen's to get
	// right is that the Who column renders the name it was given, for the
	// actor kind that used to arrive without one.
	it('renders a system-authored event\'s actor name, never the word "System" (ADR-0022)', async () => {
		await setup({
			overrides: {
				history: [
					{
						type: 'client_event',
						at: '2026-01-01T00:00:00Z',
						clientEvent: { eventType: 'updated', diff: {}, actorKind: 'system', actorName: 'DoulaCloud', createdAt: '2026-01-01T00:00:00Z' }
					}
				]
			}
		});

		await expect.element(testPage.getByRole('cell', { name: 'DoulaCloud' })).toBeVisible();
		await expect.element(testPage.getByRole('cell', { name: 'System', exact: true })).not.toBeInTheDocument();
	});

	it('shows a block naming who asked and when while a Request is pending', async () => {
		await setup({
			overrides: {
				history: [
					{
						type: 'engagement_request',
						at: '2026-01-02T12:00:00Z',
						engagementRequest: {
							requestId: 'r1',
							kind: 'postpartum',
							state: 'pending',
							requestedBy: 's1',
							requestedByName: 'Jamie Doula',
							requestedAt: '2026-01-02T12:00:00Z'
						}
					}
				]
			}
		});

		await expect
			.element(testPage.getByText('Postpartum work requested by Jamie Doula on Jan 2, 2026'))
			.toBeVisible();
	});

	// #2048: one way to change her record -- a Change on each row, into
	// the details journey's question for that row, through its door.
	it.each([
		['given name', 'name'],
		['family name', 'name'],
		['preferred name', 'name'],
		['date of birth', 'date-of-birth'],
		['email address', 'email'],
		['phone number', 'phone'],
		['address', 'address']
	])('offers a Change on the %s row into its question', async (changes, slug) => {
		await setup();

		await expect.poll(() => changeHrefs().get(changes)).toBe(
			`/practices/${practiceId}/clients/${clientId}/details?step=${encodeURIComponent(slug)}`
		);
	});

	it('offers a Change on each Practice field into its section, and none on a field no longer asked', async () => {
		await setup({
			overrides: {
				resolvedFields: [
					{ fieldId: 'f1', label: 'Pronouns', type: 'short_text', value: 'she/her' },
					{ fieldId: 'f2', label: 'Old field', type: 'short_text', value: 'kept', note: 'No longer collected' },
					{ fieldId: 'f3', label: 'Health', type: 'section_header' },
					{ fieldId: 'f4', label: 'Allergies', type: 'short_text', value: 'Peanuts' }
				]
			}
		});

		const base = `/practices/${practiceId}/clients/${clientId}/details`;
		await expect.poll(() => changeHrefs().get('Pronouns')).toBe(`${base}?step=sections%2F0`);
		expect(changeHrefs().get('Allergies')).toBe(`${base}?step=sections%2F1`);
		expect(changeHrefs().has('Old field')).toBe(false);
	});

	it('offers no Change on the portal invite, which no question asks', async () => {
		await setup();

		await expect.poll(() => changeHrefs().size).toBeGreaterThan(0);
		expect(changeHrefs().keys().some((changes) => /portal/i.test(changes))).toBe(false);
	});

	// The header keeps one action (#2048).
	it('offers no Edit and no link to the whole details journey', async () => {
		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Edit', exact: true })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('link', { name: /details$/ })).not.toBeInTheDocument();
	});

	it('offers the Engagement Request as an action naming her', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: `Start new work with ${first}` }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/${clientId}/engagement-requests/new`);
	});

	// #2142: back to the Clients list, above the heading, for every role.
	it('links back to the Clients list', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Clients', exact: true }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients`);
	});

	it('links a Doula back to her own Clients when she did not come from the list', async () => {
		await setup({ roles: ['doula'] });

		await expect
			.element(testPage.getByRole('link', { name: 'Clients', exact: true }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients?mine=true`);
	});

	it('links back to the list with the filters it was left with', async () => {
		await setup();

		navigation.afterNavigate?.({ from: { url: new URL(`https://example.test/practices/${practiceId}/clients?owes=true&doula=staff%201`) } });

		await expect
			.element(testPage.getByRole('link', { name: 'Clients', exact: true }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients?owes=true&doula=staff%201`);
	});

	// The browser's Back button restores the list's Name with its history
	// entry; this link is a new navigation, so it hands the Name back as the
	// entry's state, and the address stays free of it (#1829).
	it('hands the list its Name back through history state, and never in the address', async () => {
		await setup();
		holdClientsName('Camille');
		navigation.afterNavigate?.({ from: { url: new URL(`https://example.test/practices/${practiceId}/clients?owes=true`) } });
		const back = testPage.getByRole('link', { name: 'Clients', exact: true });

		await back.click();

		expect(goto).toHaveBeenCalledOnce();
		expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/clients?owes=true`, { state: { clientsName: 'Camille' } });
		await expect.element(back).toHaveAttribute('href', `/practices/${practiceId}/clients?owes=true`);
		expect(String(goto.mock.calls[0][0])).not.toContain('Camille');
	});

	it('hands back an empty Name when the list held none', async () => {
		await setup();
		holdClientsName('');
		navigation.afterNavigate?.({ from: { url: new URL(`https://example.test/practices/${practiceId}/clients`) } });

		await testPage.getByRole('link', { name: 'Clients', exact: true }).click();

		expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/clients`, { state: { clientsName: '' } });
	});

	// #1829: a Client's name is in no URL, so the way back carries none even
	// from an address that holds one.
	it('links back to the list without a name, even from an address that holds one', async () => {
		await setup();

		navigation.afterNavigate?.({ from: { url: new URL(`https://example.test/practices/${practiceId}/clients?owes=true&q=Cam`) } });
		await expect
			.element(testPage.getByRole('link', { name: 'Clients', exact: true }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients?owes=true`);

		navigation.afterNavigate?.({ from: { url: new URL(`https://example.test/practices/${practiceId}/clients?q=Cam`) } });
		await expect
			.element(testPage.getByRole('link', { name: 'Clients', exact: true }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients`);
	});

	it('links back to the bare list when it came from anywhere else', async () => {
		await setup();

		navigation.afterNavigate?.({ from: { url: new URL(`https://example.test/practices/${practiceId}/clients/search?q=Cam`) } });
		await expect
			.element(testPage.getByRole('link', { name: 'Clients', exact: true }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients`);

		navigation.afterNavigate?.({ from: undefined });
		await expect
			.element(testPage.getByRole('link', { name: 'Clients', exact: true }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients`);
	});

	it('links a contractor back to the same Clients list', async () => {
		await setup({ isContractor: true });

		await expect
			.element(testPage.getByRole('link', { name: 'Clients', exact: true }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients`);
	});

	// #2142: the Practice's own questions are named by the Practice, never
	// by the data model's word for them.
	it("heads the Practice's own questions with the Practice's name", async () => {
		await setup();

		await expect
			.element(testPage.getByRole('heading', { level: 2, name: `What else ${sessionStub.practiceName} asks` }))
			.toBeVisible();
		await expect.element(testPage.getByText(/Practice-defined/)).not.toBeInTheDocument();
	});

	// #2015: the empty section of the Practice's own questions sends the
	// Owner, who can add the questions, to the editor, and offers a Doula
	// nothing.
	it('sends an Owner to add a question when the Practice asks none', async () => {
		await setup({ isOwner: true, overrides: { resolvedFields: [] } });

		await expect.element(testPage.getByText(emptyQuestionsText)).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Add a question' }))
			.toHaveAttribute('href', `/practices/${practiceId}/settings/client-fields`);
	});

	it('offers a Doula no way to add a question', async () => {
		await setup({ overrides: { resolvedFields: [] } });

		await expect.element(testPage.getByText(emptyQuestionsText)).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add a question' })).not.toBeInTheDocument();
	});

	it('offers no Change on an erased record', async () => {
		await setup({ overrides: { standing: 'erased', erasedAt: '2026-03-01T00:00:00Z' } });

		await expect.element(testPage.getByText(/This Client's data was erased on request/)).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Change' })).not.toBeInTheDocument();
	});

	it('withholds Start new work from a contractor Doula (ADR-0017: she originates nothing)', async () => {
		await setup({ isContractor: true });

		await expect
			.element(testPage.getByRole('link', { name: `Start new work with ${first}` }))
			.not.toBeInTheDocument();
		// Edit follows read, not the originate rule -- a contractor keeps it.
		await expect.poll(() => changeHrefs().has('given name')).toBe(true);
	});

	it('shows an error notice when the Client fails to load', async () => {
		apiFetchWithSession.mockImplementation((path: string) =>
			Promise.resolve(
				path === '/api/staff/session' ? jsonResponse({ staffId: 'nobody' }) : jsonResponse('client not found', 404)
			)
		);

		await render(Page, {});

		await expect.element(testPage.getByText('client not found')).toBeVisible();
	});

	it('redirects to the survivor rather than rendering a tombstoned record (ADR-0017 amendment)', async () => {
		await setup({ overrides: { standing: 'merged', mergedInto: 'client-9' } });

		await expect.poll(() => goto.mock.calls.length).toBeGreaterThan(0);
		expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/clients/client-9`);
	});
});

describe('the pending-request block: Withdraw (#504)', () => {
	// Both engagement_requests kinds can be pending on the same Client at
	// once (ADR-0017's unique index is per kind), so the fixture below
	// carries one of each -- the surface a bare "Withdraw" label would
	// have hidden.
	const requestedByHerself: HistoryEntry = {
		type: 'engagement_request',
		at: '2026-01-02T12:00:00Z',
		engagementRequest: {
			requestId: 'request-mendoza-riquelme-postpartum',
			kind: 'postpartum',
			state: 'pending',
			requestedBy: 'staff-mendoza-riquelme',
			requestedByName: 'Alejandra Mendoza-Riquelme',
			requestedAt: '2026-01-02T12:00:00Z'
		}
	};
	const requestedBySomeoneElse: HistoryEntry = {
		type: 'engagement_request',
		at: '2026-01-03T09:00:00Z',
		engagementRequest: {
			requestId: 'request-okonkwo-birth',
			kind: 'birth',
			state: 'pending',
			requestedBy: 'staff-okonkwo',
			requestedByName: 'Chidinma Okonkwo',
			requestedAt: '2026-01-03T09:00:00Z'
		}
	};

	it('offers Withdraw, naming its own kind, only on the Request the signed-in Staff member made herself', async () => {
		await setup({
			overrides: { history: [requestedByHerself, requestedBySomeoneElse] },
			sessionStaffId: 'staff-mendoza-riquelme'
		});

		await expect.element(testPage.getByRole('button', { name: 'Withdraw Postpartum request' })).toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Withdraw Birth request' }))
			.not.toBeInTheDocument();
	});

	it('offers no Withdraw button when the signed-in Staff member requested nothing pending here', async () => {
		await setup({
			overrides: { history: [requestedByHerself] },
			sessionStaffId: 'staff-someone-uninvolved'
		});

		await expect.element(testPage.getByText('Postpartum work requested by')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /Withdraw/ })).not.toBeInTheDocument();
	});

	it('offers no Withdraw button when the session read itself fails', async () => {
		await setup({
			overrides: { history: [requestedByHerself] },
			sessionStaffId: 'staff-mendoza-riquelme',
			sessionOk: false
		});

		await expect.element(testPage.getByText('Postpartum work requested by')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /Withdraw/ })).not.toBeInTheDocument();
	});

	// Nothing awaits the session read, so a rejection here would surface as
	// an unhandled rejection rather than as a missing button.
	it('survives the session read failing outright, and still draws the Client', async () => {
		await setup({
			overrides: { history: [requestedByHerself] },
			sessionStaffId: 'staff-mendoza-riquelme',
			sessionThrows: true
		});

		await expect.element(testPage.getByText('Postpartum work requested by')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: /Withdraw/ })).not.toBeInTheDocument();
	});

	it('withdraws on click: the block disappears and a status notice announces it', async () => {
		// The Client is read again after the withdrawal (#2280), and the BFF
		// then answers with the Request decided by the person who asked it.
		const withdrawn: HistoryEntry = {
			...requestedByHerself,
			engagementRequest: {
				...requestedByHerself.engagementRequest,
				state: 'withdrawn',
				decidedBy: 'staff-mendoza-riquelme',
				decidedByName: 'Alejandra Mendoza-Riquelme',
				decidedAt: '2026-01-04T08:00:00Z'
			}
		} as HistoryEntry;
		let isWithdrawn = false;
		apiFetchWithSession.mockImplementation((path: string) => {
			if (path === '/api/staff/session') {
				return Promise.resolve(jsonResponse({ staffId: 'staff-mendoza-riquelme' }));
			}
			if (path.endsWith('/withdraw')) {
				isWithdrawn = true;
				return Promise.resolve(jsonResponse({ requestId: 'request-mendoza-riquelme-postpartum', state: 'withdrawn' }));
			}
			return Promise.resolve(jsonResponse({ ...baseDetail, history: [isWithdrawn ? withdrawn : requestedByHerself] }));
		});
		await render(Page, {});

		await testPage.getByRole('button', { name: 'Withdraw Postpartum request' }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(
			`/api/practices/${practiceId}/engagement-requests/request-mendoza-riquelme-postpartum/withdraw`,
			{ method: 'POST' }
		);
		await expect.element(testPage.getByRole('status')).toHaveTextContent('Postpartum work request withdrawn');
		await expect
			.element(testPage.getByText('Postpartum work requested by Alejandra Mendoza-Riquelme'))
			.not.toBeInTheDocument();
		// The History gains the withdrawal, at the time the BFF recorded
		// it, and keeps the asking beneath it.
		const withdrawnRow = testPage.getByRole('row', { name: /Postpartum work request withdrawn/ });
		await expect
			.element(withdrawnRow.getByText(formatActivityTimestamp('2026-01-04T08:00:00Z', 'America/New_York')))
			.toHaveAttribute('datetime', '2026-01-04T08:00:00Z');
		await expect.element(testPage.getByRole('cell', { name: 'Postpartum work requested' })).toBeVisible();
	});

	it('names who refused a Request, with the reason, and keeps who asked', async () => {
		await setup({
			overrides: {
				history: [
					{
						...requestedBySomeoneElse,
						engagementRequest: {
							...requestedBySomeoneElse.engagementRequest,
							state: 'refused',
							reason: 'No Doula is free that week',
							decidedBy: 'staff-renata',
							decidedByName: 'Renata Alvarez',
							decidedAt: '2026-01-05T09:00:00Z'
						}
					} as HistoryEntry
				]
			}
		});

		const refusedRow = testPage.getByRole('row', { name: /Birth work refused: No Doula is free that week/ });
		await expect.element(refusedRow.getByRole('cell', { name: 'Renata Alvarez' })).toBeVisible();
		const askedRow = testPage.getByRole('row', { name: /Birth work requested/ });
		await expect.element(askedRow.getByRole('cell', { name: 'Chidinma Okonkwo' })).toBeVisible();
	});

	it('shows the refusal text and leaves the block standing when withdraw fails', async () => {
		apiFetchWithSession.mockImplementation((path: string) => {
			if (path === '/api/staff/session') {
				return Promise.resolve(jsonResponse({ staffId: 'staff-mendoza-riquelme' }));
			}
			if (path.endsWith('/withdraw')) {
				return Promise.resolve(jsonResponse('that request is no longer pending -- it is approved', 409));
			}
			return Promise.resolve(jsonResponse({ ...baseDetail, history: [requestedByHerself] }));
		});

		await render(Page, {});
		await testPage.getByRole('button', { name: 'Withdraw Postpartum request' }).click();

		await expect
			.element(testPage.getByText('that request is no longer pending -- it is approved'))
			.toBeVisible();
		await expect
			.element(testPage.getByText('Postpartum work requested by Alejandra Mendoza-Riquelme'))
			.toBeVisible();
	});
});

describe('erasing a Client (#691, ADR-0027)', () => {
	it('shows no erase control to a non-Owner', async () => {
		await setup({ isOwner: false });

		await expect
			.element(testPage.getByRole('button', { name: "Erase this Client's data" }))
			.not.toBeInTheDocument();
	});

	it('offers Erase to an Owner once the precheck clears', async () => {
		await setup({ isOwner: true });

		await expect
			.element(testPage.getByRole('button', { name: "Erase this Client's data" }))
			.toBeVisible();
	});

	// #1711: the control sits apart from the header's everyday links, in a
	// section of its own that a screen reader reaches by its heading.
	it("puts Erase in a section of its own, apart from the record's everyday links", async () => {
		await setup({ isOwner: true });

		const section = testPage.getByRole('region', { name: `Erase ${first}'s data` });
		await expect.element(section.getByRole('button', { name: "Erase this Client's data" })).toBeVisible();
		await expect.element(section.getByRole('link')).not.toBeInTheDocument();
	});

	// #1532: erasing needs a second factor. She is told so before she tries,
	// with the way to set one up, and enrollment brings her back here.
	it('tells an Owner with no second factor that erasing needs one, in place of the button', async () => {
		await setup({ isOwner: true, hasSecondFactor: false });

		await expect
			.element(
				testPage.getByText(
					`You need two-factor authentication before you can erase ${first}'s data.`
				)
			)
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Set up two-factor authentication' }))
			.toHaveAttribute('href', `/mfa/enroll?returnTo=${encodeURIComponent(new URL(fixture.url).pathname)}`);
		await expect
			.element(testPage.getByRole('button', { name: "Erase this Client's data" }))
			.not.toBeInTheDocument();
	});

	it('shows no erase control when the precheck itself refuses', async () => {
		await setup({ isOwner: true, eligibilityStatus: 403 });

		await expect
			.element(testPage.getByRole('button', { name: "Erase this Client's data" }))
			.not.toBeInTheDocument();
	});

	it('runs no precheck for a Client already erased -- there is nothing left to settle', async () => {
		await setup({ isOwner: true, overrides: { standing: 'erased', erasedAt: '2026-03-01T00:00:00Z' } });

		expect(apiFetchWithSession).not.toHaveBeenCalledWith(
			`/api/practices/${practiceId}/clients/${clientId}/erasure`
		);
	});

	it('opens a confirmation naming the Client, what is destroyed, what is kept, and what is deferred', async () => {
		await setup({ isOwner: true });

		await testPage.getByRole('button', { name: "Erase this Client's data" }).click();

		const dialog = testPage.getByRole('dialog', { name: `Erase ${first}'s data` });
		await expect.element(dialog).toBeVisible();
		await expect.element(dialog.getByText(/erases .*'s name, email, phone, address and date of birth\./)).toBeVisible();
		await expect.element(dialog.getByText(/stay in your Practice's financial and clinical record\./)).toBeVisible();
		await expect.element(dialog.getByText(/until 90 days after its Invoice\./)).toBeVisible();
		await expect.element(dialog.getByText(/Plan Instance answers keep their words as written/)).toBeVisible();
		// #1744: the warning is read aloud, so it carries no typed double
		// hyphen and names Stripe once.
		const text = dialog.element().textContent ?? '';
		expect(text).not.toContain('--');
		expect(text.match(/Stripe/g)).toHaveLength(1);
	});

	it("blocks the confirmation while an invoice is unsettled, naming it instead of the endpoint's 409", async () => {
		await setup({
			isOwner: true,
			eligibility: {
				unsettledInvoices: [
					{ invoiceId: 'invoice-1', status: 'open', amountCents: 150_000, currency: 'usd', createdAt: '2027-01-05T00:00:00Z' }
				]
			}
		});

		await expect
			.element(testPage.getByRole('button', { name: "Erase this Client's data" }))
			.not.toBeInTheDocument();
		await expect.element(testPage.getByText(/\$1,500\.00 \(open\) from/)).toBeVisible();
	});

	// Bypasses the shared setup() to prove the screen re-reads the Client
	// rather than merging ErasureResponse's own two fields -- a real
	// server redacts givenName/email too, and only a re-fetch (not a
	// partial merge) can make those disappear without a manual reload.
	it('runs the erasure on confirm and reflects the redacted record without a reload', async () => {
		let isErased = false;
		apiFetchWithSession.mockImplementation((path: string, init?: RequestInit) => {
			if (path === '/api/staff/session') return Promise.resolve(jsonResponse({ staffId: 'nobody' }));
			if (path === `/api/practices/${practiceId}/clients/${clientId}/erasure`) {
				if (init?.method === 'POST') {
					isErased = true;
					return Promise.resolve(
						jsonResponse({
							erasedAt: '2026-04-01T00:00:00Z',
							stripeRedactionEligibleAt: '2026-07-01T00:00:00Z',
							stripeCustomersQueued: 1,
							portalAccountQueued: false
						})
					);
				}
				return Promise.resolve(jsonResponse({ unsettledInvoices: [] }));
			}
			return Promise.resolve(
				jsonResponse(
					isErased
						? { ...baseDetail, standing: 'erased', givenName: 'Erased Client', familyName: '', email: '', erasedAt: '2026-04-01T00:00:00Z', stripeRedactionEligibleAt: '2026-07-01T00:00:00Z' }
						: baseDetail
				)
			);
		});
		await render(Page, { data: { isContractor: false, isOwner: true, hasSecondFactor: true, session: sessionStub } });

		await expect.element(testPage.getByText(baseDetail.email)).toBeVisible();
		await testPage.getByRole('button', { name: "Erase this Client's data" }).click();
		const dialog = testPage.getByRole('dialog', { name: `Erase ${first}'s data` });
		await dialog.getByRole('button', { name: `Erase ${first}'s data` }).click();

		expect(apiFetchWithSession).toHaveBeenCalledWith(`/api/practices/${practiceId}/clients/${clientId}/erasure`, {
			method: 'POST'
		});
		await expect
			.element(testPage.getByText(/This Client's data was erased on request/))
			.toBeVisible();
		await expect
			.element(testPage.getByText(/Payment records at Stripe are redactable from/))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: "Erase this Client's data" }))
			.not.toBeInTheDocument();
		// The redacted record itself, not only the erasure notices -- her
		// pre-erasure email is gone without a manual reload.
		await expect.element(testPage.getByText(baseDetail.email)).not.toBeInTheDocument();
	});

	it('renders a 409 (a race on an unsettled invoice, or already erased) through the existing error notice, never raw response text', async () => {
		await setup({
			isOwner: true,
			eraseResponse: "this client's data has already been erased",
			eraseStatus: 409
		});

		await testPage.getByRole('button', { name: "Erase this Client's data" }).click();
		const dialog = testPage.getByRole('dialog', { name: `Erase ${first}'s data` });
		await dialog.getByRole('button', { name: `Erase ${first}'s data` }).click();

		await expect
			.element(testPage.getByText("this client's data has already been erased"))
			.toBeVisible();
		// ConfirmDialog's own contract: left open on a rejected onConfirm.
		await expect.element(dialog).toBeVisible();
	});
});

describe('a Client merged from two records (#813)', () => {
	// The constraint the decision on #813 put hardest: the merged Client
	// carries two audit trails under one name, permanently, and the screen
	// must say so rather than implying one history. The two can never fold
	// together -- each is sealed under its own key and the activity log is
	// append-only -- so this is not a rendering preference, it is the only
	// honest way to draw what the database holds.
	it('labels each entry that came from the absorbed record, and leaves the survivor own entries unlabeled', async () => {
		await setup();

		await expect
			.element(testPage.getByText('from another record, before the two were combined', { exact: false }).first())
			.toBeVisible();
		// The survivor's own entries stay plain -- a label on everything
		// would say nothing.
		await expect
			.element(testPage.getByRole('cell', { name: 'Record created', exact: true }).first())
			.toBeVisible();
	});

	it('says the record was combined, when, and by whom', async () => {
		await setup();

		const merged = baseDetail.mergedFrom![0]!;
		await expect
			.element(testPage.getByText('This Client was combined with another record', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText(formatActivityTimestamp(merged.mergedAt, 'America/New_York'), { exact: false }).first())
			.toBeVisible();
		await expect.element(testPage.getByText(merged.mergedByName!, { exact: false }).first()).toBeVisible();
	});

	it('says nothing about a combination for an ordinary Client', async () => {
		await setup({ overrides: { mergedFrom: undefined, history: [] } });

		await expect
			.element(testPage.getByText('This Client was combined with', { exact: false }))
			.not.toBeInTheDocument();
	});

	it('still explains the combination after an erasure has made both histories unreadable', async () => {
		// The whole reason merged_at and merged_by_staff_id are plaintext
		// columns rather than a sealed diff: this is the moment the sealed
		// answer would be gone and the question would still be asked.
		await setup({ overrides: { standing: 'erased', erasedAt: '2026-09-01T00:00:00Z' } });

		await expect
			.element(testPage.getByText('This Client was combined with another record', { exact: false }))
			.toBeVisible();
		await expect
			.element(testPage.getByText(baseDetail.mergedFrom![0]!.mergedByName!, { exact: false }).first())
			.toBeVisible();
	});
});
