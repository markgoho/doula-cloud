import { forgetTypedForms, keepTyped, typed } from '#lib/typedForms.js';
import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { sentJson } from '#testing/sentRequests.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { type ClientDetailRead, type RecordEngagement } from '#lib/clientDetail.js';
import { firstName, fullName } from '#lib/personName.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../../../routeFixture.js';
import type { RequestDoulas } from '#lib/engagementRequest.js';
import type { LedgerEntry } from '#lib/billing.js';
import { knownAsFrom } from '#lib/intakeJourney.js';
import { gotoWithOutcome } from '#lib/outcome.js';
import { captureLanding } from '#lib/testOutcome.js';
import { expectFocusedRefusal } from '#lib/testRefusal.js';
import { expectNeedsConnection } from '#lib/testReadFailure.js';
import { agencyRoster, detail as baseDetail, fixture, ownDoula, soloRoster, teamRoster } from './page.fixture.js';
import { goto, pageState } from '#testing/routePage.js';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

/*
 * The Client this Request is about, and the `page` it reads, both come
 * from the route's own fixture (#596) -- so what this spec asserts on
 * and what the continuum sweep measures are one description. `vi.mock`
 * is hoisted above every import, so `pageState` is declared empty and
 * filled from the fixture once the imports have run. Same installation,
 * through the same `toPageState`, as `route-continuum.svelte.spec.ts`.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const { practiceId, clientId } = fixture.params;
const clientDetailHref = `/practices/${practiceId}/clients/${clientId}`;
// The heading names her in full; the button and every line under the
// heading, by her first name (the brief's Voice rule 2, #2115).
const clientFullName = fullName(baseDetail);
const clientName = firstName(baseDetail);
// What every message about her calls her: her preferred name, or her
// given name (#463).
const knownAs = knownAsFrom(baseDetail);
// #1612: the first sentence of what an approver reads about the Credit.
const costSentence = `Adding care for ${clientName} uses 1 Credit.`;
// #2186: the error summary's entry for a press the balance refuses.
const creditRefusal = `Buy Credits to add care for ${clientName}. You have none left.`;

const liveEngagement: RecordEngagement = {
	engagementId: 'engagement-0',
	kind: 'postpartum',
	status: 'active',
	createdAt: '2026-01-01T00:00:00Z',
	doulas: [],
	newMessages: 0
};

const draftKey = `engagement-request:${clientId}`;

// The person at the form in every fixture session: the first entry of
// each of the fixture's Doula lists, and `practiceSession`'s own staffId.
const self = defined(ownDoula.items[0]);
const selfLabel = `${self.name} (you)`;

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	forgetTypedForms();
});

interface MockOptions {
	detail?: ClientDetailRead;
	roles?: string[];
	balance?: number;
	// The ledger's rows. None by default, which reads as "N Credits".
	ledger?: LedgerEntry[];
	doulas?: RequestDoulas;
	requestOutcome?: unknown;
	requestStatus?: number;
}

function mockFetches({
	detail = baseDetail,
	roles = ['doula'],
	balance = 3,
	ledger = [],
	doulas = ownDoula,
	requestOutcome,
	requestStatus = 201
}: MockOptions = {}) {
	// The Membership (roles) comes off page.data.session (#835), not a
	// fetch this mock has to answer.
	pageState.data = {
		session: {
			practiceId,
			staffId: self.staffId,
			practiceName: 'Riverside Doula Collective',
			roles,
			isContractor: false
		}
	};
	apiFetchWithSession.mockImplementation((path: string) => {
		if (path.endsWith('/billing')) return Promise.resolve(jsonResponse({ balance, price: { unitAmountCents: 2000, currency: 'usd' }, ledger: { items: ledger, hasMore: false } }));
		if (path.endsWith('/engagement-request-doulas')) return Promise.resolve(jsonResponse(doulas));
		if (path.endsWith('/engagement-requests')) {
			return Promise.resolve(jsonResponse(requestOutcome ?? { requestId: 'request-1', state: 'pending' }, requestStatus));
		}
		return Promise.resolve(jsonResponse(detail));
	});
}

async function setup(options: MockOptions = {}) {
	mockFetches(options);
	await render(Page, {});
	await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
	return options;
}

async function chooseBirthDueMarch() {
	await testPage.getByLabelText('Birth').click();
	await testPage.getByLabelText('Due date').fill('2027-03-01');
}

/**
 * The body the form posted to the Request endpoint.
 */
type PostedBody = { kind: string; dueDate: string; note: string; doulaStaffId?: string };
function postedBody(): PostedBody {
	const call = apiFetchWithSession.mock.calls.find(([path]) => path.endsWith('/engagement-requests'));
	return sentJson(call?.[1]) as PostedBody;
}

describe('a record that was joined to another', () => {
	it('goes to the survivor the same form', async () => {
		mockFetches({ detail: { id: baseDetail.id, standing: 'merged', mergedInto: 'client-2' } });
		await render(Page, {});

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/clients/client-2/engagement-requests/new`, { replace: true }));
	});

	it('still reads an erased record as it is', async () => {
		await setup({ detail: { ...baseDetail, standing: 'erased' } });

		expect(goto).not.toHaveBeenCalled();
	});
});

describe('the line under the title, and the way back', () => {
	it('names her in full with the month she became a Client, and leads back to her record', async () => {
		await setup();

		await expect.element(testPage.getByText(`${clientFullName} · Client since Sep 2024`, { exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Back', exact: true })).toHaveAttribute('href', `${clientDetailHref}#care`);
	});
});

// #1710: intake's save lands here, and says so.
describe('the status message after intake saves the Client (#1710)', () => {
	it('says the Client is saved, as a status, and takes focus', async () => {
		mockFetches();
		goto.mockImplementationOnce(async () => {
			await render(Page, {});
		});

		await gotoWithOutcome(fixture.url, `${knownAs} saved as a Client.`);

		const message = testPage.getByRole('status').filter({ hasText: `${knownAs} saved as a Client.` });
		await expect.element(message).toBeVisible();
		await expect.element(message).toHaveFocus();
	});

	it('says nothing on a visit no save sent, such as a reload', async () => {
		await setup();

		await expect.element(testPage.getByText(/saved as a Client\.$/)).not.toBeInTheDocument();
	});
});

describe('a record that cannot be read', () => {
	it('says it needs a connection, with a way to try again and a way back, and recovers on retry', async () => {
		mockFetches();
		apiFetchWithSession.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')));
		await render(Page, {});

		await expectNeedsConnection(clientDetailHref);

		mockFetches();
		await testPage.getByRole('button', { name: 'Try again' }).click();

		await expect
			.element(testPage.getByRole('heading', { level: 1, name: `Ask to add care for ${clientFullName}` }))
			.toBeVisible();
	});

	it('says it could not load the page when the read fails, never the status or the body', async () => {
		mockFetches();
		apiFetchWithSession.mockImplementation(() => Promise.resolve(jsonResponse({ error: 'boom' }, 503)));
		await render(Page, {});

		await expect.element(testPage.getByText(SERVICE_PROBLEM)).toBeVisible();
		await expect.element(testPage.getByText('boom')).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('button', { name: 'Try again' })).toBeVisible();
	});
});

describe('the Engagement Request screen', () => {
	it('titles the page with her full name and labels the button with her first name (#2115)', async () => {
		await setup({ roles: ['owner'], balance: 3 });

		await expect
			.element(testPage.getByRole('heading', { level: 1, name: `Add care for ${clientFullName}`, exact: true }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: 'Add care', exact: true }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Back to the record', exact: true }))
			.toBeVisible();
	});

	it('shows a Doula the "Ask to" phrasing and no Credit preview', async () => {
		await setup({ roles: ['doula'] });

		await expect.element(testPage.getByRole('button', { name: 'Ask to add care' })).toBeVisible();
		expect(testPage.getByText(costSentence).elements()).toHaveLength(0);
	});

	it('tells an Owner on the signup bonus alone that it is Welcome credits, and what is left after', async () => {
		await setup({
			roles: ['owner'],
			balance: 3,
			ledger: [{ origin: 'signup_bonus', quantity: 3, createdAt: '2026-10-01T00:00:00Z' }]
		});

		await expect.element(testPage.getByRole('button', { name: 'Add care' })).toBeVisible();
		const sentence = testPage.getByText(
			`${costSentence} You have 3 Welcome credits. After this, you have 2.`,
			{ exact: true }
		);
		await expect.element(sentence).toBeVisible();
		// A fact on the form, not an announcement: no live region holds it.
		// Read off the DOM because the absence of a live region has no
		// accessible query of its own.
		expect(sentence.element().closest('[aria-live], [role="status"], [role="alert"]')).toBeNull();
		// No price: the Credits screen is the one place that says one (#285).
		expect(testPage.getByText(/costs|\$/).elements()).toHaveLength(0);
	});

	it('says Credits where the balance is not the signup bonus alone, and one Credit in the singular', async () => {
		await setup({
			roles: ['owner'],
			balance: 1,
			ledger: [{ origin: 'purchase', quantity: 1, createdAt: '2026-10-01T00:00:00Z' }]
		});

		await expect
			.element(
				testPage.getByText(`${costSentence} You have 1 Credit. After this, you have 0.`, { exact: true })
			)
			.toBeVisible();
	});

	it('states a zero balance before any submit, never a negative balance after', async () => {
		await setup({ roles: ['owner'], balance: 0 });

		await expect
			.element(testPage.getByText("You're out of Credits. One covers this care, for $20."))
			.toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Buy Credits' })).toBeVisible();
		expect(testPage.getByText(costSentence).elements()).toHaveLength(0);
		expect(testPage.getByText(/-1/).elements()).toHaveLength(0);
	});

	it('saves what she typed while a zero balance is already on screen, before any submit', async () => {
		await setup({ roles: ['owner'], balance: 0 });

		await testPage.getByLabelText('Birth').click();
		await testPage.getByLabelText('Due date').fill('2027-03-01');

		await expect.poll(() => typed(draftKey)).toMatchObject({ dueDate: '2027-03-01' });
	});

	// #1512: an Owner or an Admin approves her own request in the same act,
	// so nobody else reads the note and the field says nothing about an
	// approver. A request that waits says who reads it.
	it.each([['owner'], ['admin']])('asks an %s for an optional note with no word about an approver', async (role) => {
		await setup({ roles: [role] });

		const note = testPage.getByLabelText('Note (optional)', { exact: true });
		await expect.element(note).toBeVisible();
		await expect.element(note).not.toHaveAccessibleDescription();
	});

	it('tells a Doula who reads the note on a request that waits', async () => {
		await setup({ roles: ['doula'] });

		await expect
			.element(testPage.getByLabelText('Note (optional)', { exact: true }))
			.toHaveAccessibleDescription('An Owner or an Admin reads this with your request.');
	});

	it('shows an Admin the same words', async () => {
		await setup({ roles: ['admin'], balance: 5 });

		await expect.element(testPage.getByRole('button', { name: 'Add care' })).toBeVisible();
		await expect
			.element(
				testPage.getByText(`${costSentence} You have 5 Credits. After this, you have 4.`, { exact: true })
			)
			.toBeVisible();
	});

	it('refuses a submit with no kind chosen, client-side, before any request', async () => {
		await setup();

		await testPage.getByLabelText('No Doula').click();
		await testPage.getByRole('button', { name: 'Ask to add care' }).click();

		await expect
			.element(testPage.getByRole('link', { name: 'Select whether this is birth or postpartum care' }))
			.toBeVisible();
		// GOV.UK asks for the refusal twice: the summary link above, and
		// again against the radio group itself. Both are role="alert" -- the
		// summary comes first in the DOM, so the group's own message is the
		// last one.
		await expect
			.element(testPage.getByRole('alert').last())
			.toHaveTextContent('Select whether this is birth or postpartum care');
		// The load calls (detail, session) are the only requests made -- the
		// refusal never reached the network.
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(
			expect.stringContaining('/engagement-requests'),
			expect.anything()
		);
	});

	it('says the due date is needed for birth work before anything is pressed', async () => {
		await setup();

		await expect
			.element(testPage.getByText('Needed for a birth. Optional for postpartum care.'))
			.toBeVisible();
		await testPage.getByLabelText('Birth').click();
		await expect
			.element(testPage.getByText('Needed for a birth. Optional for postpartum care.'))
			.toBeVisible();
	});

	it('demands a due date on birth work', async () => {
		await setup();

		await testPage.getByLabelText('Birth').click();
		await testPage.getByRole('button', { name: 'Ask to add care' }).click();

		await expect.element(testPage.getByRole('link', { name: 'Enter the due date' })).toBeVisible();
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(
			expect.stringContaining('/engagement-requests'),
			expect.anything()
		);
	});

	it('sends postpartum work with no due date, which ADR-0017 makes nullable', async () => {
		await setup();

		await testPage.getByLabelText('Postpartum').click();
		await testPage.getByLabelText('No Doula').click();
		await testPage.getByRole('button', { name: 'Ask to add care' }).click();

		await expect.poll(() => goto.mock.calls.length).toBeGreaterThan(0);
		// "No Doula" travels as no doulaStaffId at all, which the BFF reads
		// as nobody named.
		expect(postedBody()).toStrictEqual({ kind: 'postpartum', dueDate: '', note: '' });
	});

	// ADR-0090: one birth is one Credit, so the way on is the care that is there.
	it.each([
		['active', 'Add to it, with no Credit.'],
		['completed', 'Reopen it and add to it, with no Credit.']
	])('leads to the %s care this birth has, or sends it as a different birth', async (status, act) => {
		await setup({
			roles: ['admin'],
			requestOutcome: { code: 'SAME_BIRTH', message: 'This Client already has care for this birth.', engagementId: 'engagement-0', kind: 'birth', status },
			requestStatus: 409
		});
		await testPage.getByLabelText('Postpartum').click();
		await testPage.getByLabelText(selfLabel).click();
		await testPage.getByRole('button', { name: 'Add care' }).click();

		await expect
			.element(testPage.getByRole('link', { name: `${clientName} already has care for this birth. ${act}` }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-0`);

		mockFetches({ roles: ['admin'], requestOutcome: { requestId: 'request-1', state: 'approved', engagementId: 'engagement-9' } });
		await testPage.getByRole('button', { name: "It's a different birth" }).click();

		await expect.poll(() => goto.mock.calls.length).toBeGreaterThan(0);
		expect(sentJson(apiFetchWithSession.mock.calls.at(-1)?.[1])).toMatchObject({ kind: 'postpartum', differentBirth: true });
	});

	it('warns on a second live piece of work without blocking the submit', async () => {
		await setup({ detail: { ...baseDetail, engagements: [liveEngagement] } });

		await expect.element(testPage.getByText('is already a Client in your care', { exact: false })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Postpartum care' })).toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-0`);

		await testPage.getByLabelText('Birth').click();
		await testPage.getByLabelText('Due date').fill('2027-03-01');
		await testPage.getByLabelText(selfLabel).click();
		await testPage.getByRole('button', { name: 'Ask to add care' }).click();

		await expect.poll(() => goto.mock.calls.length).toBeGreaterThan(0);
	});

	// #1611: an approved start has an Engagement, and the flow ends on it
	// with a message that the work started.
	it('lands on the Engagement it started when the start is approved', async () => {
		await setup({
			roles: ['owner', 'admin', 'doula'],
			doulas: soloRoster,
			requestOutcome: { requestId: 'request-1', state: 'approved', engagementId: 'engagement-1' }
		});

		await chooseBirthDueMarch();
		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Add care' }).click();

		await expect.poll(() => landing.href).toBe(`/practices/${practiceId}/engagements/engagement-1`);
		expect(landing.message).toBe(`Birth care for ${knownAs} added.`);
	});

	// A request that waits for an approver has no Engagement yet, so it
	// lands on her record, where the pending block is, and says the
	// request is sent (#1710).
	it('lands back on the Client detail hub when the request waits for an approver', async () => {
		await setup();

		await testPage.getByLabelText('Postpartum').click();
		await testPage.getByLabelText('Due date').fill('2027-03-01');
		await testPage.getByLabelText('Note').fill('Referred by the hospital');
		await testPage.getByLabelText(selfLabel).click();
		const landing = captureLanding(goto);
		await testPage.getByRole('button', { name: 'Ask to add care' }).click();

		await expect.poll(() => landing.href).toBe(`${clientDetailHref}#care`);
		expect(landing.message).toBe('Your request to add postpartum care is waiting for approval.');

		expect(postedBody()).toEqual({
			kind: 'postpartum',
			dueDate: '2027-03-01',
			note: 'Referred by the hospital',
			doulaStaffId: self.staffId
		});
	});

	/*
	 * #2186: a press the balance refuses says so where she is looking. The
	 * error summary takes focus and announces it, and its one entry is the
	 * way forward, a link to the Credits screen. Both paths end the same:
	 * a balance already empty when the form opened, and the race where it
	 * still held a Credit at load and none at the press. Either way the
	 * BFF is what refuses, so both press through to its 402.
	 */
	describe('a press the balance refuses (#2186)', () => {
		it.each([
			['empty when the form opened', 0],
			['spent between opening the form and pressing', 3]
		])('moves focus to a refusal that links to Buy credits, on a balance %s', async (_, balance) => {
			await setup({ roles: ['owner'], balance, requestStatus: 402 });

			await chooseBirthDueMarch();
			await testPage.getByLabelText('No Doula').click();
			await testPage.getByRole('button', { name: 'Add care' }).click();

			await expectFocusedRefusal(creditRefusal, `/practices/${practiceId}/settings/credits`);
			// Said once: the notice the form opened with gives way to the
			// summary, and the stale "After this, it has 2." sentence goes.
			expect(testPage.getByText("You're out of Credits. One covers this care, for $20.").elements()).toHaveLength(0);
			expect(testPage.getByText(costSentence).elements()).toHaveLength(0);
			// Nothing was lost: the same mounted form still holds what she typed.
			await expect.element(testPage.getByLabelText('Due date')).toHaveValue('2027-03-01');
			await expect.element(testPage.getByLabelText('Birth')).toBeChecked();
			expect(goto).not.toHaveBeenCalled();
			expect(typed(draftKey)).toMatchObject({ dueDate: '2027-03-01' });
		});

		it('lists the refusal beside the questions still unanswered, so one press says everything', async () => {
			await setup({ roles: ['owner'], balance: 0, requestStatus: 402 });

			await testPage.getByRole('button', { name: 'Add care' }).click();

			await expect
				.element(testPage.getByRole('link', { name: 'Select whether this is birth or postpartum care' }))
				.toBeVisible();
			await expect.element(testPage.getByRole('link', { name: creditRefusal, exact: true })).toBeVisible();
			expect(apiFetchWithSession).not.toHaveBeenCalledWith(
				expect.stringMatching(/\/engagement-requests$/),
				expect.anything()
			);
		});
	});

	// #4319: a first start is refused until her address is verified.
	it('keeps what she typed and sends the link again where her address is not verified', async () => {
		await setup({
			roles: ['owner'],
			requestStatus: 409,
			requestOutcome: { code: 'EMAIL_NOT_VERIFIED', message: 'Verify your email address to add care.' }
		});

		await chooseBirthDueMarch();
		await testPage.getByLabelText('No Doula').click();
		await testPage.getByRole('button', { name: 'Add care' }).click();

		await expect.element(testPage.getByText(`Verify your email address to add care for ${clientName}.`)).toBeVisible();
		await expect.element(testPage.getByLabelText('Due date')).toHaveValue('2027-03-01');
		expect(typed(draftKey)).toMatchObject({ dueDate: '2027-03-01' });
		expect(goto).not.toHaveBeenCalled();

		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({}, 202));
		await testPage.getByRole('button', { name: 'Send a new verification link' }).click();

		await expect.element(testPage.getByText('Verification link sent')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenLastCalledWith('/api/staff/verify-email/request', expect.anything());
	});

	it('says why the link could not be sent', async () => {
		await setup({ roles: ['owner'], requestStatus: 409, requestOutcome: { code: 'EMAIL_NOT_VERIFIED' } });
		await chooseBirthDueMarch();
		await testPage.getByLabelText('No Doula').click();
		await testPage.getByRole('button', { name: 'Add care' }).click();

		apiFetchWithSession.mockResolvedValueOnce(jsonResponse({ message: 'Too many tries. Wait a minute.' }, 429));
		await testPage.getByRole('button', { name: 'Send a new verification link' }).click();

		await expect.element(testPage.getByText('Too many tries. Wait a minute.')).toBeVisible();
	});

	it('restores a saved draft on mount, the far side of the Buy Credits round trip', async () => {
		keepTyped(draftKey, { kind: 'postpartum', dueDate: '2027-06-15', note: 'Twins', doula: '' });

		await setup();

		await expect.element(testPage.getByLabelText('Postpartum')).toBeChecked();
		await expect.element(testPage.getByLabelText('Due date')).toHaveValue('2027-06-15');
		await expect.element(testPage.getByLabelText('Note')).toHaveValue('Twins');
	});

	it('surfaces the endpoint refusal as an error rather than a silent failure', async () => {
		await setup({ requestOutcome: 'a pending request for this client and kind already exists', requestStatus: 409 });

		await chooseBirthDueMarch();
		await testPage.getByLabelText('No Doula').click();
		await testPage.getByRole('button', { name: 'Ask to add care' }).click();

		await expect
			.element(testPage.getByText('a pending request for this client and kind already exists'))
			.toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	// #1611: the second action leaves the Client saved and nothing
	// started, so it says where it goes rather than "Cancel".
	it('exposes the kind options, due date, note, submit and the way to her record as reachable, labeled controls', async () => {
		await setup();

		await expect.element(testPage.getByLabelText('Birth')).toBeVisible();
		await expect.element(testPage.getByLabelText('Postpartum')).toBeVisible();
		await expect.element(testPage.getByLabelText('Due date')).toBeVisible();
		await expect.element(testPage.getByLabelText('Note')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Ask to add care' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Back to the record' }))
			.toHaveAttribute('href', `${clientDetailHref}#care`);
		await expect.element(testPage.getByRole('link', { name: 'Cancel' })).not.toBeInTheDocument();
	});

	/*
	 * "Who is the Doula?" (#1596, ADR-0017's amendment on #1515). The
	 * lists are the route fixture's own: the one-Doula Practice, the
	 * seven-Doula team and the fourteen-Doula agency as their Owners read
	 * them (radios, then a select, #2034), and a plain Doula's.
	 */
	describe('Who is the Doula?', () => {
		it('opens answered where the person at the form is the only Doula at the Practice', async () => {
			await setup({ roles: ['owner', 'admin', 'doula'], doulas: soloRoster });

			await expect.element(testPage.getByRole('group', { name: 'Who is the Doula?' })).toBeVisible();
			await expect.element(testPage.getByLabelText(selfLabel)).toBeChecked();
			await expect.element(testPage.getByLabelText('No Doula')).not.toBeChecked();
		});

		it('sends the solo Owner herself with no press on the question', async () => {
			await setup({
				roles: ['owner', 'admin', 'doula'],
				doulas: soloRoster,
				requestOutcome: { requestId: 'request-1', state: 'approved', engagementId: 'engagement-1' }
			});

			await chooseBirthDueMarch();
			await testPage.getByRole('button', { name: 'Add care' }).click();

			await expect.poll(() => goto.mock.calls.length).toBeGreaterThan(0);
			expect(postedBody().doulaStaffId).toBe(self.staffId);
		});

		it('lets the only Doula say No Doula in one press', async () => {
			await setup({ roles: ['owner', 'admin', 'doula'], doulas: soloRoster });

			await testPage.getByLabelText('Postpartum').click();
			await testPage.getByLabelText('No Doula').click();
			await testPage.getByRole('button', { name: 'Add care' }).click();

			await expect.poll(() => goto.mock.calls.length).toBeGreaterThan(0);
			expect(postedBody().doulaStaffId).toBeUndefined();
		});

		it('lists every Doula the BFF answers for an Owner, herself first and No Doula last, with nothing selected', async () => {
			await setup({ roles: ['owner', 'admin', 'doula'], doulas: teamRoster });

			const group = testPage.getByRole('group', { name: 'Who is the Doula?' });
			const radios = group.getByRole('radio');
			await expect.element(radios.first()).toHaveAccessibleName(selfLabel);
			await expect.element(radios.last()).toHaveAccessibleName('No Doula');
			expect(radios.elements()).toHaveLength(teamRoster.items.length + 1);
			for (const radio of radios.elements()) {
				expect((radio as HTMLInputElement).checked).toBe(false);
			}
			// A colleague carries her name alone: "(you)" marks one person.
			await expect.element(group.getByLabelText('Hana Kim', { exact: true })).toBeVisible();
		});

		// #2034: past seven Doulas, a select with her and No Doula first.
		it('asks with a select past seven Doulas, herself and No Doula first, with nothing selected', async () => {
			await setup({ roles: ['owner', 'admin', 'doula'], doulas: agencyRoster });

			const select = testPage.getByRole('combobox', { name: 'Who is the Doula?' });
			await expect.element(select).toBeVisible();
			await expect.element(select).toHaveValue('');
			const labels = [...(select.element() as HTMLSelectElement).options].map((option) => option.label);
			expect(labels.slice(0, 3)).toEqual(['Choose a Doula', selfLabel, 'No Doula']);
			expect(labels).toHaveLength(agencyRoster.items.length + 2);
			expect(testPage.getByRole('radio', { name: selfLabel }).elements()).toHaveLength(0);
		});

		it('refuses the submit until she chooses, at a Practice with several Doulas', async () => {
			await setup({ roles: ['owner', 'admin', 'doula'], doulas: agencyRoster });

			await testPage.getByLabelText('Postpartum').click();
			await testPage.getByRole('button', { name: 'Add care' }).click();

			// GOV.UK's two places: the summary link, and the question itself.
			await expect
				.element(testPage.getByRole('link', { name: 'Select who the Doula is, or select No Doula' }))
				.toHaveAttribute('href', '#engagement-request-doula');
			await expect
				.element(testPage.getByRole('alert').last())
				.toHaveTextContent('Select who the Doula is, or select No Doula');
			expect(apiFetchWithSession).not.toHaveBeenCalledWith(
				expect.stringContaining('/engagement-requests'),
				expect.anything()
			);
		});

		it('sends the colleague an Owner names', async () => {
			await setup({ roles: ['owner', 'admin', 'doula'], doulas: agencyRoster });

			await testPage.getByLabelText('Postpartum').click();
			await testPage.getByRole('combobox', { name: 'Who is the Doula?' }).selectOptions('Hana Kim');
			await testPage.getByRole('button', { name: 'Add care' }).click();

			await expect.poll(() => goto.mock.calls.length).toBeGreaterThan(0);
			expect(postedBody().doulaStaffId).toBe('staff-7');
		});

		it('offers a plain Doula herself and No Doula, and nobody else, with nothing selected', async () => {
			await setup({ roles: ['doula'] });

			const radios = testPage.getByRole('group', { name: 'Who is the Doula?' }).getByRole('radio');
			expect(radios.elements()).toHaveLength(2);
			await expect.element(testPage.getByLabelText(selfLabel)).not.toBeChecked();
			await expect.element(testPage.getByLabelText('No Doula')).not.toBeChecked();
		});

		it('offers No Doula alone at a Practice with nobody to name', async () => {
			await setup({ roles: ['owner'], doulas: { items: [], callerIsOnlyDoula: false } });

			const radios = testPage.getByRole('group', { name: 'Who is the Doula?' }).getByRole('radio');
			expect(radios.elements()).toHaveLength(1);
			await expect.element(testPage.getByLabelText('No Doula')).not.toBeChecked();
		});

		it('puts a refusal the endpoint names on doulaStaffId against the question', async () => {
			await setup({
				roles: ['owner', 'admin', 'doula'],
				doulas: teamRoster,
				requestStatus: 400,
				requestOutcome: {
					code: 'INVALID_ARGUMENT',
					message: "the named staff member can't be the Doula on this request: contractor",
					details: { doulaStaffId: 'Select an employee Doula, or select No Doula.' }
				}
			});

			await testPage.getByLabelText('Postpartum').click();
			await testPage.getByLabelText('Hana Kim', { exact: true }).click();
			await testPage.getByRole('button', { name: 'Add care' }).click();

			await expect
				.element(testPage.getByRole('link', { name: 'Select an employee Doula, or select No Doula.' }))
				.toHaveAttribute('href', '#engagement-request-doula-staff-1');
			expect(goto).not.toHaveBeenCalled();
		});

		it('restores the answer a saved draft holds', async () => {
			keepTyped(draftKey, { kind: 'postpartum', dueDate: '', note: '', doula: 'staff-7' });

			await setup({ roles: ['owner', 'admin', 'doula'], doulas: teamRoster });

			await expect.element(testPage.getByLabelText('Hana Kim', { exact: true })).toBeChecked();
		});

		it('drops a saved answer the list no longer offers, and opens as it would with no draft', async () => {
			keepTyped(draftKey, { kind: 'postpartum', dueDate: '', note: '', doula: 'staff-gone' });

			await setup({ roles: ['owner', 'admin', 'doula'], doulas: soloRoster });

			await expect.element(testPage.getByLabelText(selfLabel)).toBeChecked();
		});

		it('says so when the Doula list cannot be read, rather than drawing a form with no question', async () => {
			mockFetches();
			apiFetchWithSession.mockImplementation((path: string) =>
				path.endsWith('/engagement-request-doulas')
					? Promise.resolve(jsonResponse('work reaches her as an offer', 403))
					: Promise.resolve(jsonResponse(baseDetail))
			);
			await render(Page, {});

			await expect.element(testPage.getByText('work reaches her as an offer')).toBeVisible();
			await expect.element(testPage.getByRole('group', { name: 'Kind of care' })).not.toBeInTheDocument();
		});
	});
});
