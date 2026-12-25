import { SERVICE_PROBLEM, CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { expectFieldError } from '#lib/components/molecules/LabeledField.testing.js';
import { isLinkKept, keepLink } from '#lib/emailedLink.testing.js';
import Page from './+page.svelte';
import { fixture } from './page.fixture.js';
import { apiFetch } from '#testing/apiMock.js';
import { pageState } from '#testing/routePage.js';

/*
 * The pre-account Offer read's own refusal path (#1107).
 *
 * This screen was the last signed-out form in the app relying on the
 * browser's own bubble to stop an empty access code. What is asserted
 * here is the half a static gate cannot see: that the page refuses the
 * submit itself, before anything reaches the network, and reports the
 * refusal twice from one string -- once in the summary at the top, once
 * beside the control.
 *
 * `page.params`/`page.url` are read through `#lib/appState.svelte.js`,
 * which reads `$app/state` -- mocked at that source so the shim itself
 * runs, the same arrangement `confirm-sign-in-address`'s spec uses. Each
 * case starts from the fixture's own URL, so this spec and the continuum
 * sweep describe one screen.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('$app/paths', () => ({ resolve: (route: string) => route }));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const offerBody = {
	offerId: 'offer-1',
	state: 'offered',
	clientFirstInitial: 'R',
	clientArea: 'Brighton',
	dueDate: '2027-03-14',
	amountCents: 90_000,
	employmentType: 'contractor',
	offeredAt: '2026-09-01T00:00:00Z',
	expiresAt: '2026-09-30T00:00:00Z',
	getsWork: 'first_yes'
};

function jsonOK(body: unknown): Response {
	return { ok: true, status: 200, json: () => Promise.resolve(body) } as Response;
}

function refusal(message: string, status = 400, code?: string): Response {
	return Response.json({ message, code }, { status });
}

interface SetupOptions {
	url?: string;
	/**
	What each call answers, in order; the last one repeats.
	*/
	responses?: Response[];
}

async function setup({ url = fixture.url, responses = [jsonOK(offerBody)] }: SetupOptions = {}) {
	pageState.url = new URL(url);
	pageState.params ={ offerId: 'offer-1' };
	const calls: string[] = [];
	let index = 0;
	apiFetch.mockImplementation((path: string) => {
		calls.push(path);
		return Promise.resolve(responses[Math.min(index++, responses.length - 1)]);
	});
	await render(Page);
	return { calls };
}

const openButton = () => testPage.getByRole('button', { name: 'Open offer' });
const summaryHeading = () => testPage.getByRole('heading', { name: 'There is a problem' });

beforeEach(() => {
	apiFetch.mockReset();
	sessionStorage.clear();
});

describe('the pre-account Offer read refuses its own submit', () => {
	it('shows no summary before anything has been submitted', async () => {
		await setup();

		await expect.element(testPage.getByLabelText('Access code')).toBeVisible();
		expect(summaryHeading().elements()).toHaveLength(0);
	});

	it('refuses an empty code in our words, without calling the endpoint', async () => {
		const { calls } = await setup();

		await openButton().click();

		await expect.element(summaryHeading()).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Enter the six-digit code from your email' }))
			.toBeVisible();
		expect(calls).toHaveLength(0);
	});

	it('links the summary entry at the control it is about', async () => {
		await setup();

		await openButton().click();

		await expect
			.element(testPage.getByRole('link', { name: 'Enter the six-digit code from your email' }))
			.toHaveAttribute('href', '#offer-access-code');
		await expect
			.element(testPage.getByLabelText('Access code'))
			.toHaveAttribute('id', 'offer-access-code');
	});

	it('reports the same refusal beside the control, not only once at the top', async () => {
		await setup();

		await openButton().click();

		// Two renderings of one string: the summary's link and the field's
		// own message. `getByText` would find both, so the field's is read
		// off the control's aria-describedby instead.
		await expect
			.element(testPage.getByLabelText('Access code'))
			.toHaveAttribute('aria-describedby', 'offer-access-code-error');
		// expectFieldError polls (#1223) rather than asserting once as this
		// line used to -- the message is already on screen by the time this
		// runs, so it settles on the first check; the assertion is unchanged.
		await expectFieldError('offer-access-code', 'Enter the six-digit code from your email');
	});

	it('refuses a code that is not six digits, and shows what one looks like', async () => {
		const { calls } = await setup();

		await testPage.getByLabelText('Access code').fill('12ab');
		await openButton().click();

		await expect
			.element(
				testPage.getByRole('link', { name: 'Enter the code in the correct format, like 123456' })
			)
			.toBeVisible();
		expect(calls).toHaveLength(0);
	});

	it('opens the Offer when the code is six digits', async () => {
		const { calls } = await setup();

		await testPage.getByLabelText('Access code').fill('123456');
		await openButton().click();

		await expect.element(testPage.getByText('Brighton')).toBeVisible();
		// #2236: the due date in the product's own format, not as stored.
		await expect.element(testPage.getByText('Mar 14, 2027', { exact: true })).toBeVisible();
		expect(calls).toEqual(['/api/offers/offer-1/lookup']);
		expect(apiFetch).toHaveBeenLastCalledWith(
			'/api/offers/offer-1/lookup',
			expect.objectContaining({ body: JSON.stringify({ token: 'offer-token-1', code: '123456' }) })
		);
	});

	/*
	 * A wrong code and an expired token come back as one sentence the BFF
	 * wrote, and the screen does not decide which of the two it thinks
	 * happened -- so the entry is untargeted, the same reasoning
	 * `recovery-code` writes down for its own refusal.
	 */
	it("shows the endpoint's own refusal in the summary, pointed at no field", async () => {
		await setup({ responses: [refusal('this offer has expired')] });

		await testPage.getByLabelText('Access code').fill('123456');
		await openButton().click();

		await expect.element(summaryHeading()).toBeVisible();
		await expect.element(testPage.getByText('this offer has expired')).toBeVisible();
		expect(testPage.getByRole('link', { name: 'this offer has expired' }).elements()).toHaveLength(
			0
		);
	});

	it.each([
		['no token at all', ''],
		['its token in the query, the out-of-date shape', '?token=offer-token-1']
	])('still refuses a link with %s, before asking for a code', async (_, query) => {
		await setup({ url: `https://example.test/(signed-out)/offers/offer-1${query}` });

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('This link is not complete.');
		await expect.element(testPage.getByText('Ask the practice to send the offer again.')).toBeVisible();
		expect(openButton().elements()).toHaveLength(0);
	});
});

async function openAndDecline(answer: Response) {
	await setup({ responses: [jsonOK(offerBody), answer] });
	await testPage.getByLabelText('Access code').fill('123456');
	await openButton().click();
	await testPage.getByRole('button', { name: 'Decline', exact: true }).click();
	await testPage.getByLabelText('Reason (optional)').fill('I am away that week');
	await testPage.getByRole('button', { name: 'Decline offer' }).click();
}

describe('declining from the emailed link', () => {
	it('sends the reason and shows the Offer declined', async () => {
		await openAndDecline(jsonOK({ offerId: 'offer-1', state: 'declined' }));

		await expect.element(testPage.getByText('Declined', { exact: true })).toBeVisible();
		expect(apiFetch).toHaveBeenLastCalledWith(
			'/api/offers/offer-1/decline',
			expect.objectContaining({
				body: JSON.stringify({ token: 'offer-token-1', code: '123456', reason: 'I am away that week' })
			})
		);
	});

	it('keeps the dialog and the reason when the decline is refused', async () => {
		await openAndDecline(refusal('This Offer has been withdrawn, so you cannot decline it.', 409));

		await expect.element(testPage.getByText('This Offer has been withdrawn, so you cannot decline it.')).toBeVisible();
		await expect.element(testPage.getByLabelText('Reason (optional)')).toHaveValue('I am away that week');
	});
});

const JOIN_URL = 'https://example.test/(signed-out)/accept-invite#token=offer-token-1';
const OTHER_OFFER_URL = 'https://example.test/(signed-out)/offers/offer-2#token=offer-token-1';

async function openWith(answer: Response | Error) {
	keepLink(fixture.url);
	await setup();
	apiFetch.mockImplementation(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)));
	await testPage.getByLabelText('Access code').fill('123456');
	await openButton().click();
}

describe('the token the tab keeps for a reload (#4169)', () => {
	it.each(['accepted', 'declined', 'withdrawn', 'superseded', 'expired'])('is dropped when the Offer opens %s', async (state) => {
		await openWith(jsonOK({ ...offerBody, state }));

		await expect.element(testPage.getByText('Status')).toBeVisible();
		expect(isLinkKept(fixture.url)).toBe(false);
	});

	it.each([
		['no such Offer', 404, 'NOT_FOUND'],
		['every code guess spent', 429, 'OFFER_CODE_EXHAUSTED']
	])('is dropped when the read answers %s', async (_, status, code) => {
		await openWith(refusal('refused', status, code));

		await expect.element(testPage.getByText('refused')).toBeVisible();
		expect(isLinkKept(fixture.url)).toBe(false);
	});

	it.each([
		['a wrong code', refusal('refused', 403, 'FORBIDDEN'), 'refused'],
		['a rate limit', refusal('refused', 429, 'RATE_LIMITED'), 'Too many tries in a short time. Try again later.'],
		['a duplicate still running', refusal('refused', 409, 'IDEMPOTENCY_KEY_IN_FLIGHT'), 'refused'],
		['a server failure', refusal('refused', 500, 'INTERNAL'), SERVICE_PROBLEM],
		['a lost connection', new TypeError('refused'), CONNECTION_PROBLEM]
	])('is kept after %s', async (_, answer, words) => {
		await openWith(answer);

		await expect.element(testPage.getByText(words)).toBeVisible();
		expect(isLinkKept(fixture.url)).toBe(true);
	});

	it('is kept while the Offer is open', async () => {
		await openWith(jsonOK(offerBody));

		await expect.element(testPage.getByText('Brighton')).toBeVisible();
		expect(isLinkKept(fixture.url)).toBe(true);
	});

	it('is dropped by a decline, with the copy the join page kept', async () => {
		keepLink(fixture.url);
		keepLink(JOIN_URL);
		await openAndDecline(jsonOK({ offerId: 'offer-1', state: 'declined' }));

		await expect.element(testPage.getByText('Declined', { exact: true })).toBeVisible();
		expect(isLinkKept(fixture.url)).toBe(false);
	});

	it('is kept for another Offer that carries the same token', async () => {
		keepLink(OTHER_OFFER_URL);
		await openAndDecline(jsonOK({ offerId: 'offer-1', state: 'declined' }));

		await expect.element(testPage.getByText('Declined', { exact: true })).toBeVisible();
		expect(isLinkKept(OTHER_OFFER_URL)).toBe(true);
	});

	it.each([
		['found answered already', 409, 'CONFLICT', false, 'not declined'],
		['refused by a server failure', 500, 'INTERNAL', true, SERVICE_PROBLEM]
	])('after a decline %s', async (_, status, code, isKept, words) => {
		keepLink(fixture.url);
		await openAndDecline(refusal('not declined', status, code));

		await expect.element(testPage.getByText(words)).toBeVisible();
		expect(isLinkKept(fixture.url)).toBe(isKept);
	});

	it('says the link was used on a reload after the answer', async () => {
		sessionStorage.setItem('doula-cloud:emailed-link:/(signed-out)/offers/offer-1', 'spent');
		await setup({ url: 'https://example.test/(signed-out)/offers/offer-1' });

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('This link has expired or was already used.');
	});
});

describe('an Offer of work the family picks a Doula for (#4289)', () => {
	it('says who gets the work and the day, and says nothing of accepting', async () => {
		await setup({ responses: [jsonOK({ ...offerBody, getsWork: 'family_pick', familyDecidesBy: '2026-09-20' })] });
		await testPage.getByLabelText('Access code').fill('123456');
		await openButton().click();

		await expect.element(testPage.getByText('The Doula the family picks')).toBeVisible();
		await expect.element(testPage.getByText('Sep 20, 2026')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Join and answer' })).toBeVisible();
		expect(testPage.getByText(/accept/i).elements()).toHaveLength(0);
	});
});
