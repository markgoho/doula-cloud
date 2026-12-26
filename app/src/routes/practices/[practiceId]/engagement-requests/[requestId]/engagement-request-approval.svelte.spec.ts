import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { expectFocusedRefusal } from '#lib/testRefusal.js';
import type { ApprovalDetail } from '#lib/engagementRequest.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { detail as baseDetail, fixture } from './page.fixture.js';
import { firstName, fullName } from '#lib/personName.js';
import { goto, pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

/*
 * The Request this screen decides on, and the `page` it reads, both come
 * from the route's own fixture (#596) -- so the screen this spec asserts
 * on and the screen the continuum sweep measures are one description.
 * `vi.mock` is hoisted above every import, so `pageState` is declared
 * empty and filled from the fixture once the imports have run; the route
 * reads `page` inside its own functions rather than destructuring it at
 * module scope, so the later write is seen. Same installation, through
 * the same `toPageState`, as `route-continuum.svelte.spec.ts`.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('$app/navigation', () => import('#testing/routePage.js'));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const { practiceId, requestId } = fixture.params;
const clientName = fullName(baseDetail.client);
// Her name in the lines under the heading: the first name (the brief's
// Voice rule 2, #2115). The heading and the summary's Client row keep the
// full name.
const clientFirstName = firstName(baseDetail.client);
/*
 * A Note is optional on `ApprovalDetail` and the fixture always carries
 * one -- it is the URL #530 measured, and the whole reason the sweep
 * finds this screen at 320px. Narrowed once, loudly: a fixture that lost
 * its Note would otherwise turn an assertion about the screen into an
 * assertion about `undefined`.
 */
const { note } = baseDetail;
if (note === undefined) {
	throw new Error(`${fixture.name} must carry a Note: it is the value this screen is measured on.`);
}
const requestPath = `/api/practices/${practiceId}/engagement-requests/${requestId}`;

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	sessionStorage.clear();
});

interface MockOptions {
	detail?: ApprovalDetail;
	detailStatus?: number;
	detailBody?: unknown;
	approveStatus?: number;
	approveBody?: unknown;
	refuseStatus?: number;
	refuseBody?: unknown;
}

function mockFetches({
	detail = baseDetail,
	detailStatus = 200,
	detailBody,
	approveStatus = 200,
	approveBody,
	refuseStatus = 200,
	refuseBody
}: MockOptions = {}) {
	apiFetchWithSession.mockImplementation((path: string) => {
		if (path.endsWith('/approve')) {
			return Promise.resolve(
				jsonResponse(
					approveBody ?? { requestId: 'request-1', engagementId: 'engagement-9', state: 'approved' },
					approveStatus
				)
			);
		}
		if (path.endsWith('/refuse')) {
			return Promise.resolve(jsonResponse(refuseBody ?? { requestId: 'request-1', state: 'refused' }, refuseStatus));
		}
		return Promise.resolve(jsonResponse(detailBody ?? detail, detailStatus));
	});
}

async function setup(options: MockOptions = {}) {
	mockFetches(options);
	await render(Page, {});
	await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
}

/*
 * #2043: the decision is one question with two answers and one Continue.
 * Answering is choosing a radio, then (for Refuse) the reason revealed
 * under it, then Continue -- the way a person does it.
 */
const approveRadio = () => testPage.getByRole('radio', { name: 'Approve' });
const refuseRadio = () => testPage.getByRole('radio', { name: 'Decline' });
const reasonField = () => testPage.getByLabelText('Why are you declining this?');
const continueButton = () => testPage.getByRole('button', { name: 'Continue' });

async function approve() {
	await approveRadio().click();
	await continueButton().click();
}

async function refuse(reason: string) {
	await refuseRadio().click();
	if (reason) await reasonField().fill(reason);
	await continueButton().click();
}

// A Request that cannot be rendered has no page heading -- the Template
// draws the refusal alone -- so the load-failure cases wait on the
// message instead.
async function setupUnreadable(options: MockOptions) {
	mockFetches(options);
	await render(Page, {});
}

describe('the approval screen', () => {
	it('reads the Request by its own id, independent of any inbox', async () => {
		await setup();

		expect(apiFetchWithSession).toHaveBeenCalledWith(requestPath);
	});

	it('shows every fact the approver decides on, including the balance after the Credit', async () => {
		await setup();

		await expect.element(testPage.getByText(`${clientName} — new to this Practice`)).toBeVisible();
		await expect.element(testPage.getByText(`${baseDetail.requestedByName} on Aug 1, 2026`)).toBeVisible();
		await expect.element(testPage.getByText('Birth', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Mar 1, 2027')).toBeVisible();
		await expect.element(testPage.getByText(note)).toBeVisible();
		await expect.element(testPage.getByText('1 Credit', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Balance after')).toBeVisible();
		await expect.element(testPage.getByText('2', { exact: true })).toBeVisible();
	});

	it('names a Client the Practice already knows as known, and lists her Engagements', async () => {
		await setup({
			detail: {
				...baseDetail,
				client: { ...baseDetail.client, isNewToPractice: false },
				engagements: [
					{ engagementId: 'engagement-1', kind: 'postpartum', status: 'completed', createdAt: '2024-05-02T00:00:00Z' }
				]
			}
		});

		await expect.element(testPage.getByText(`${clientName} — already known here`)).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: /^Postpartum care, added .+ — Completed$/ }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-1`);
	});

	it('shows the Doula the Request names, beside the kind and the due date', async () => {
		await setup();

		await expect.element(testPage.getByText('Doula', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Marguerite Throckmorton-Balasubramanian')).toBeVisible();
		await expect.element(testPage.getByText('No Doula')).not.toBeInTheDocument();
	});

	it('says "No Doula" for a Request that names nobody', async () => {
		await setup({ detail: { ...baseDetail, doulaStaffId: undefined, doulaName: undefined } });

		await expect.element(testPage.getByText('No Doula')).toBeVisible();
	});

	it('draws no control that amends the kind, the due date or the Doula', async () => {
		await setup();

		await expect.element(testPage.getByLabelText('Kind of care')).not.toBeInTheDocument();
		await expect.element(testPage.getByLabelText('Due date')).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('combobox')).not.toBeInTheDocument();
		// The only radios are the decision's own two answers (#2043).
		await expect.element(refuseRadio()).toBeVisible();
		expect(testPage.getByRole('radio').elements()).toHaveLength(2);
	});

	it('shows why approval was refused when the named Doula can no longer be attached', async () => {
		const reason =
			'Marguerite Throckmorton-Balasubramanian is now a contractor, and a contractor takes on work by accepting an Offer. Decline this request, then add the care again and name another Doula or no Doula yet.';
		await setup({ approveStatus: 409, approveBody: reason });

		await approve();

		await expect.element(testPage.getByText(reason)).toBeVisible();
		// The Request stays pending, so the question is still on screen.
		await expect.element(refuseRadio()).toBeVisible();
		await expect.element(continueButton()).toBeEnabled();
		expect(goto).not.toHaveBeenCalled();
	});

	it('warns on a second live piece of work without blocking the decision', async () => {
		await setup({ detail: { ...baseDetail, warning: 'This Client is already in care' } });

		await expect.element(testPage.getByText(`${clientFirstName} is already a Client in your care.`, { exact: false })).toBeVisible();
		await expect.element(approveRadio()).toBeEnabled();
	});

	it('leads to the care this birth has already (ADR-0090)', async () => {
		await setup({
			approveStatus: 409,
			approveBody: { code: 'SAME_BIRTH', message: 'This Client already has care for this birth.', engagementId: 'engagement-3', kind: 'birth', status: 'active' }
		});
		await approve();

		await expect
			.element(testPage.getByRole('link', { name: `${clientFirstName} already has care for this birth. Add to it, with no Credit.` }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/engagement-3`);
		expect(goto).not.toHaveBeenCalled();
	});

	it('approves and lands on the Engagement the approval created', async () => {
		await setup();

		await approve();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/engagements/engagement-9`));
	});

	it('offers Buy credits inline on an empty balance, before any press', async () => {
		await setup({ detail: { ...baseDetail, balance: 0, balanceAfter: -1 } });

		await expect.element(testPage.getByRole('link', { name: 'Buy Credits' })).toHaveAttribute(
			'href',
			`/practices/${practiceId}/settings/credits`
		);
		// The Notice already says there is nothing to spend -- the negative
		// arithmetic behind it never reaches the screen (#1235).
		await expect.element(testPage.getByText('Balance after')).not.toBeInTheDocument();
		await expect.element(testPage.getByText('-1', { exact: true })).not.toBeInTheDocument();

		// The hint under Approve says so too, without the negative number.
		await expect.element(testPage.getByText('Uses 1 Credit. There are none left.')).toBeVisible();
	});

	/*
	 * #2284, the approval sibling of #2186: a press the balance refuses
	 * says so where she is looking. The error summary takes focus and
	 * announces it, and its one entry links to the Credits screen. Both
	 * paths end the same: a balance already empty when the screen opened,
	 * and the race where it held a Credit then and none at the press.
	 * Either way the BFF is what refuses, so both press through to its 402.
	 */
	describe('a press the balance refuses (#2284)', () => {
		const creditRefusal = `Buy Credits to approve care for ${clientFirstName}. You have none left.`;

		it.each([
			['empty when the screen opened', { balance: 0, balanceAfter: -1 }],
			['spent between opening the screen and pressing', { balance: 3, balanceAfter: 2 }]
		])('moves focus to a refusal that links to Buy credits, on a balance %s', async (_, balances) => {
			await setup({ detail: { ...baseDetail, ...balances }, approveStatus: 402 });

			await approve();

			await expectFocusedRefusal(creditRefusal, `/practices/${practiceId}/settings/credits`);
			// Said once: the notice the screen opened with gives way to the
			// summary, and no stale "Balance after" stays beside it.
			expect(testPage.getByText("You're out of Credits. One covers this care.").elements()).toHaveLength(0);
			expect(testPage.getByText('Balance after').elements()).toHaveLength(0);
			await expect.element(testPage.getByText('Uses 1 Credit. There are none left.')).toBeVisible();
			// The screen is still the same decision, and the way back from
			// buying Credits is remembered.
			await expect.element(testPage.getByText(`${baseDetail.requestedByName} on Aug 1, 2026`)).toBeVisible();
			expect(goto).not.toHaveBeenCalled();
			expect(sessionStorage.getItem('engagement-request-approval-return')).toBe(
				`/practices/${practiceId}/engagement-requests/${requestId}`
			);
		});
	});

	it('leaves the way back to this decision behind before sending her to buy credits', async () => {
		await setup({ detail: { ...baseDetail, balance: 0, balanceAfter: -1 } });

		await expect
			.element(testPage.getByRole('link', { name: 'Buy Credits' }))
			.toBeVisible();
		expect(sessionStorage.getItem('engagement-request-approval-return')).toBe(
			`/practices/${practiceId}/engagement-requests/${requestId}`
		);
	});

	it('forgets the way back once she is on the screen again, so it is offered only once', async () => {
		sessionStorage.setItem('engagement-request-approval-return', `/practices/${practiceId}/engagement-requests/${requestId}`);

		await setup();

		expect(sessionStorage.getItem('engagement-request-approval-return')).toBeNull();
	});

	it('says what Approve spends and what is left, under the answer itself', async () => {
		await setup();

		await expect.element(testPage.getByText('Uses 1 Credit. 2 left after this.')).toBeVisible();
	});

	it('opens with neither answer chosen and asks the reason only under Refuse', async () => {
		await setup();

		await expect.element(approveRadio()).not.toBeChecked();
		await expect.element(refuseRadio()).not.toBeChecked();
		await expect.element(reasonField()).not.toBeInTheDocument();

		await refuseRadio().click();

		await expect.element(reasonField()).toBeVisible();
	});

	it('refuses Continue with no answer, before any request', async () => {
		await setup();

		await continueButton().click();

		await expect
			.element(testPage.getByRole('link', { name: 'Select whether you approve this care' }))
			.toHaveAttribute('href', '#engagement-request-decision-approve');
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
	});

	it('refuses to submit a refusal with no reason, client-side, before any request', async () => {
		await setup();

		await refuse('');

		await expect
			.element(testPage.getByRole('link', { name: "Enter why you're declining this request" }))
			.toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledTimes(1);
	});

	it('refuses with the reason and lands back on her record', async () => {
		await setup();

		await refuse('No capacity in March');

		await vi.waitFor(() =>
			expect(apiFetchWithSession).toHaveBeenCalledWith(
				`${requestPath}/refuse`,
				expect.objectContaining({ body: JSON.stringify({ reason: 'No capacity in March' }) })
			)
		);
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`/practices/${practiceId}/clients/${baseDetail.client.clientId}`));
	});

	it('surfaces a Request somebody already decided rather than rendering a dead screen', async () => {
		await setupUnreadable({ detailStatus: 409, detailBody: 'This request is already approved' });

		await expect.element(testPage.getByText('This request is already approved')).toBeVisible();
		await expect.element(approveRadio()).not.toBeInTheDocument();
	});

	it('surfaces an endpoint refusal on approve as an error rather than a silent failure', async () => {
		await setup({ approveStatus: 409, approveBody: 'This request has already been answered' });

		await approve();

		await expect.element(testPage.getByText('This request has already been answered')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('exposes the decision controls and her record as reachable, labeled controls', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('group', { name: 'Do you approve this care?' }))
			.toBeVisible();
		await expect.element(approveRadio()).toBeVisible();
		await refuseRadio().click();
		await expect.element(reasonField()).toBeVisible();
		await expect.element(continueButton()).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: `View ${clientFirstName}'s record`, exact: true }))
			.toHaveAttribute('href', `/practices/${practiceId}/clients/${baseDetail.client.clientId}`);
	});
});

// #4319: a first approval is refused until the approver's address is verified.
describe('an approval refused for an unverified address', () => {
	it('keeps her answer and offers the verification link again', async () => {
		await setup({
			approveStatus: 409,
			approveBody: { code: 'EMAIL_NOT_VERIFIED', message: 'Verify your email address to add care.' }
		});

		await approve();

		await expect
			.element(testPage.getByText(`Verify your email address to approve care for ${clientFirstName}.`))
			.toBeVisible();
		await expect.element(approveRadio()).toBeChecked();
		await expect.element(testPage.getByRole('button', { name: 'Send a new verification link' })).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});
});
