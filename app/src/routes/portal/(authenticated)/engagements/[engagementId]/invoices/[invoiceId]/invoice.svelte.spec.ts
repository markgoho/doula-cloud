import { defined } from '#testing/defined.js';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { toApiResponder, toPageState } from '../../../../../../routeFixture.js';
import {
	asByHand,
	asPaidAndReturned,
	asPaymentOnItsWay,
	bouncedInvoice,
	byHandInvoice,
	fixture,
	invoice,
	paidReturnedInvoice,
	payment,
	paymentRefusal
} from './page.fixture.js';
import Page from './+page.svelte';
import { BANK_PAYMENT_BOUNCED_MESSAGE } from '#lib/clientRegister.js';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
// The loading Skeleton reserves space with `var(--text-body-size)`, which
// only exists once the tokens are loaded -- the real app loads them in the
// root layout. See invoices.svelte.spec.ts's identical import.
import '#lib/styles/app.css';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

/*
 * One Client-portal Invoice (#1564, #1020). Each branch is the fixture's
 * own variant, so this spec and the continuum sweep describe the same
 * screens. Stripe.js is a double: the real one is a third party's script
 * and a cross-origin iframe.
 */
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const replaceState = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ replaceState }));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const stripeDouble = vi.hoisted(() => {
	const element = { on: vi.fn(), mount: vi.fn() };
	const elements = { create: vi.fn(() => element) };
	const stripe = { elements: vi.fn(() => elements), confirmPayment: vi.fn(), retrievePaymentIntent: vi.fn() };
	return { element, elements, stripe, loadStripe: vi.fn() };
});
vi.mock('@stripe/stripe-js', () => ({ loadStripe: stripeDouble.loadStripe }));

function jsonResponse(body: unknown) {
	return { ok: true, json: () => Promise.resolve(body) } as Response;
}

/**
What Stripe answers for the PaymentIntent she came back with: a status, an error, or no answer at all.
*/
type Returned = 'unreachable' | { status: string } | { error: { message: string } };

const succeeded: Returned = { status: 'succeeded' };

async function setupInvoice(
	respond: (path: string) => Promise<Response> | Response = toApiResponder(fixture),
	url: string = fixture.url,
	returned: Returned = succeeded
) {
	pageState.url = new URL(url);
	replaceState.mockReset();
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation(respond);
	stripeDouble.loadStripe.mockReset();
	stripeDouble.loadStripe.mockResolvedValue(stripeDouble.stripe);
	stripeDouble.stripe.confirmPayment.mockReset();
	stripeDouble.stripe.retrievePaymentIntent.mockReset();
	if (returned === 'unreachable') {
		stripeDouble.stripe.retrievePaymentIntent.mockRejectedValue(new Error('network'));
	} else {
		stripeDouble.stripe.retrievePaymentIntent.mockResolvedValue(
			'status' in returned ? { paymentIntent: { status: returned.status } } : returned
		);
	}
	stripeDouble.element.on.mockReset();
	stripeDouble.element.mount.mockReset();
	await render(Page);
}

/**
A Stripe-rail Invoice the server will give a payment secret for.
*/
const payable = (path: string) => jsonResponse(path.endsWith('/payment') ? payment : invoice);

/**
Fires the Element's `ready` event the way Stripe.js does.
*/
async function markElementReady() {
	await vi.waitFor(() => expect(stripeDouble.element.on).toHaveBeenCalled());
	const handler = stripeDouble.element.on.mock.calls.find(([name]) => name === 'ready')![1] as () => void;
	handler();
}

describe('Client-portal Invoice (#1564)', () => {
	it("names her Invoice by its number and states its facts in the register's words", async () => {
		await setupInvoice();

		await expect
			.element(page.getByRole('heading', { level: 1, name: `Invoice ${invoice.reference}` }))
			.toBeVisible();
		await expect.element(page.getByText('$3,350.00')).toBeVisible();
		await expect.element(page.getByText('Not yet paid')).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/portal/engagements/engagement-1/invoices/invoice-1');
	});

	it('states the day an unpaid Invoice is due, and nothing about it being late (#2836)', async () => {
		await setupInvoice();

		await expect.element(page.getByText('May 10, 2027')).toBeVisible();
		await expect.element(page.getByText('Due', { exact: true })).toBeVisible();
		expect(document.body.textContent).not.toMatch(/overdue|\blate\b/i);
	});

	it('states no due day where the server sent none, and says nothing in its place', async () => {
		await setupInvoice(() => jsonResponse({ ...invoice, dueOn: undefined }));

		await expect.element(page.getByText('Not yet paid')).toBeVisible();
		expect(page.getByText('Due', { exact: true }).elements()).toHaveLength(0);
	});

	it('shows the Invoice-number sentence and nothing pay-like on the by-hand rail', async () => {
		await setupInvoice(asByHand.respond);

		await expect
			.element(
				page.getByText(
					`Your Practice collects this invoice directly. Quote invoice ${byHandInvoice.reference} when you pay.`
				)
			)
			.toBeVisible();
		expect(document.querySelectorAll('[data-payment-element-mount]')).toHaveLength(0);
		expect(page.getByRole('button').elements()).toHaveLength(0);
		// Nothing to ask the server for: it would refuse a by-hand Invoice.
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(expect.stringContaining('/payment'));
	});

	it('shows a paid, partly returned Invoice with its method and no pay area', async () => {
		await setupInvoice(asPaidAndReturned.respond);

		await expect.element(page.getByText('Paid — $250.00 returned to you')).toBeVisible();
		await expect.element(page.getByText('How you paid')).toBeVisible();
		await expect.element(page.getByText('Bank transfer')).toBeVisible();
		expect(document.querySelectorAll('[data-payment-element-mount]')).toHaveLength(0);
		expect(page.getByText(/Quote invoice/).elements()).toHaveLength(0);
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(expect.stringContaining('/payment'));
	});

	it('draws no back link: the nav answers it', async () => {
		await setupInvoice();

		await expect.element(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Back to Invoices' })).not.toBeInTheDocument();
	});

	it('says so when the Invoice cannot be read', async () => {
		await setupInvoice(() => Promise.resolve({ ok: false, text: () => Promise.resolve('nope') } as Response));

		await expect.element(page.getByText('nope')).toBeVisible();
	});

	it('falls back to a generic sentence when the failure is not an Error', async () => {
		// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the test is of a non-Error rejection
		await setupInvoice(() => Promise.reject('nope'));

		await expect.element(page.getByText('Failed to load invoice')).toBeVisible();
	});

	// #1574: the Invoice has no empty state -- a missing Invoice is a load
	// error -- so its states are loading, error and loaded. Until it arrives
	// the one <h1> is the Invoices heading, the same name the tab carries.
	it('names the screen with one h1 while it loads', async () => {
		await setupInvoice(() => new Promise<Response>(() => {}));

		await expect.element(page.getByRole('status', { name: 'Loading invoice' })).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 1, name: 'Invoices' })).toBeVisible();
		expect(page.getByRole('heading', { level: 1 }).elements()).toHaveLength(1);
	});

	it('names the screen with one h1 when the Invoice cannot be read', async () => {
		// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the test is of a non-Error rejection
		await setupInvoice(() => Promise.reject('nope'));

		await expect.element(page.getByText('Failed to load invoice')).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 1, name: 'Invoices' })).toBeVisible();
		expect(page.getByRole('heading', { level: 1 }).elements()).toHaveLength(1);
	});

	it('names the screen with one h1 once loaded', async () => {
		await setupInvoice();

		await expect.element(page.getByRole('heading', { level: 1, name: `Invoice ${invoice.reference}` })).toBeVisible();
		expect(page.getByRole('heading', { level: 1 }).elements()).toHaveLength(1);
	});
});

describe('paying a Stripe-rail Invoice in our own chrome (#1020)', () => {
	// #2039: the Practice's setup is a fact about the Practice, with the
	// way to pay another way -- info, not an error, by #2002's rule.
	it('states that the Practice cannot take a card yet as a fact, and offers nothing to press', async () => {
		await setupInvoice();

		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent(
				`Your Practice is not set up to take card payments yet. Contact ${fixture.pageData!.practiceName as string} to pay another way.`
			);
		expect(page.getByRole('alert').elements()).toHaveLength(0);
		expect(page.getByText(paymentRefusal.message).elements()).toHaveLength(0);
		expect(page.getByRole('button').elements()).toHaveLength(0);
		expect(stripeDouble.loadStripe).not.toHaveBeenCalled();
	});

	it("reads any other refusal in the server's own words, as an error", async () => {
		await setupInvoice((path) =>
			path.endsWith('/payment')
				? Response.json({ code: 'FAILED_PRECONDITION', message: 'This Invoice is not waiting for a payment.' }, { status: 409 })
				: jsonResponse(invoice)
		);

		await expect.element(page.getByRole('alert')).toHaveTextContent('This Invoice is not waiting for a payment.');
	});

	// #2225's walk: back from Klarna, payment_intent.succeeded landed between the
	// Invoice read and the secret read, and she was shown a refusal for a
	// payment that had gone through.
	it('shows where the Invoice stands now when it was paid between the two reads', async () => {
		let reads = 0;
		await setupInvoice((path) => {
			if (path.endsWith('/payment')) {
				return Response.json({ code: 'FAILED_PRECONDITION', message: 'This Invoice is not waiting for a payment.' }, { status: 409 });
			}
			reads += 1;
			return jsonResponse(reads === 1 ? invoice : { ...invoice, status: 'paid', paidOn: '2027-02-04' });
		});

		await expect.element(page.getByText('Paid', { exact: true }).first()).toBeVisible();
		expect(page.getByRole('alert').elements()).toHaveLength(0);
		expect(page.getByText('Not yet paid').elements()).toHaveLength(0);
	});

	// jscpd:ignore-start -- a spec shape that repeats across specs; this change only awaits its render
	it('keeps the refusal when the Invoice cannot be read again', async () => {
		let reads = 0;
		await setupInvoice((path) => {
			if (path.endsWith('/payment')) {
				return Response.json({ code: 'FAILED_PRECONDITION', message: 'This Invoice is not waiting for a payment.' }, { status: 409 });
			}
			reads += 1;
			// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the test is of a non-Error rejection
			return reads === 1 ? jsonResponse(invoice) : Promise.reject('down');
	// jscpd:ignore-end
		});

		await expect.element(page.getByRole('alert')).toHaveTextContent('This Invoice is not waiting for a payment.');
	});

	it('falls back to a retry sentence when the secret cannot be fetched and no reason came back', async () => {
		// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the test is of a non-Error rejection
		await setupInvoice((path) => (path.endsWith('/payment') ? Promise.reject('down') : jsonResponse(invoice)));

		await expect.element(page.getByText('We could not start this payment. Try again.')).toBeVisible();
	});

	it("mounts Stripe's Element on the Practice's connected account, with the figure in the button", async () => {
		await setupInvoice(payable);

		await expect.element(page.getByRole('button', { name: 'Pay $3,350.00' })).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/portal/engagements/engagement-1/invoices/invoice-1/payment');
		expect(stripeDouble.loadStripe).toHaveBeenCalledWith(payment.publishableKey, { stripeAccount: payment.stripeAccountId });
		expect(stripeDouble.stripe.elements).toHaveBeenCalledWith({ clientSecret: payment.clientSecret });
		expect(stripeDouble.elements.create).toHaveBeenCalledWith('payment', { wallets: { link: 'never' } });
		expect(stripeDouble.element.mount).toHaveBeenCalledTimes(1);
		// The mount point is a bare div with no role and no name.
		expect(document.querySelectorAll('[data-payment-element-mount]')).toHaveLength(1);
	});

	it('cannot be pressed until the Element is ready', async () => {
		await setupInvoice(payable);
		const pay = page.getByRole('button', { name: 'Pay $3,350.00' });

		await expect.element(pay).toBeDisabled();
		await markElementReady();

		await expect.element(pay).toBeEnabled();
	});

	it('confirms the payment and says only that it was sent, never that the Invoice is paid', async () => {
		await setupInvoice(payable);
		stripeDouble.stripe.confirmPayment.mockResolvedValue({ paymentIntent: { status: 'succeeded' } });
		await expect.element(page.getByRole('button', { name: 'Pay $3,350.00' })).toBeVisible();
		await markElementReady();

		await page.getByRole('button', { name: 'Pay $3,350.00' }).click();

		await expect
			.element(page.getByText('Your payment was sent. This invoice will show as Paid once it is confirmed.'))
			.toBeVisible();
		expect(stripeDouble.stripe.confirmPayment).toHaveBeenCalledWith({
			elements: stripeDouble.elements,
			confirmParams: { return_url: fixture.url },
			redirect: 'if_required'
		});
		expect(page.getByRole('button', { name: /Pay/ }).elements()).toHaveLength(0);
		// The label is the model's, and it has not changed yet.
		await expect.element(page.getByText('Not yet paid')).toBeVisible();
	});

	// #2225: a bank debit is processing for days, so the page says it is
	// on its way and when to expect it, never that it is done.
	it('says a bank payment is on its way and when to expect it, and offers nothing more to pay', async () => {
		await setupInvoice(payable);
		stripeDouble.stripe.confirmPayment.mockResolvedValue({ paymentIntent: { status: 'processing' } });
		await markElementReady();

		await page.getByRole('button', { name: 'Pay $3,350.00' }).click();

		await expect.element(page.getByRole('status').filter({ hasText: onItsWayMessage })).toBeVisible();
		await expect.element(page.getByText('Payment on its way')).toBeVisible();
		expect(page.getByText('Not yet paid').elements()).toHaveLength(0);
		expect(page.getByRole('button', { name: /Pay/ }).elements()).toHaveLength(0);
		expect(page.getByText(/Your payment was sent/).elements()).toHaveLength(0);
	});

	it('says it did not go through when Stripe answers with no error but nothing paid', async () => {
		await setupInvoice(payable);
		stripeDouble.stripe.confirmPayment.mockResolvedValue({ paymentIntent: { status: 'requires_payment_method' } });
		await markElementReady();

		await page.getByRole('button', { name: 'Pay $3,350.00' }).click();

		await expect.element(page.getByText('Your payment did not go through. Try again.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Pay $3,350.00' })).toBeEnabled();
	});

	it("shows Stripe's own message when the payment is declined, and lets her try again", async () => {
		await setupInvoice(payable);
		stripeDouble.stripe.confirmPayment.mockResolvedValue({ error: { message: 'Your card was declined.' } });
		await markElementReady();

		await page.getByRole('button', { name: 'Pay $3,350.00' }).click();

		await expect.element(page.getByText('Your card was declined.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Pay $3,350.00' })).toBeEnabled();
	});

	it('falls back to a sentence when a declined payment carries no message', async () => {
		await setupInvoice(payable);
		stripeDouble.stripe.confirmPayment.mockResolvedValue({ error: {} });
		await markElementReady();

		await page.getByRole('button', { name: 'Pay $3,350.00' }).click();

		await expect.element(page.getByText('Your payment did not go through. Try again.')).toBeVisible();
	});

	it('says so when confirming fails outright', async () => {
		await setupInvoice(payable);
		stripeDouble.stripe.confirmPayment.mockRejectedValue(new Error('network'));
		await markElementReady();

		await page.getByRole('button', { name: 'Pay $3,350.00' }).click();

		await expect.element(page.getByText('Your payment did not go through. Try again.')).toBeVisible();
	});

	it('says so when Stripe.js cannot be loaded', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation(payable);
		stripeDouble.loadStripe.mockReset();
		stripeDouble.loadStripe.mockRejectedValue(new Error('blocked'));
		await render(Page);

		await expect.element(page.getByText('We could not load the payment form. Try again.')).toBeVisible();
	});

	it('says so when Stripe.js loads nothing', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation(payable);
		stripeDouble.loadStripe.mockReset();
		stripeDouble.loadStripe.mockResolvedValue(undefined);
		await render(Page);

		await expect.element(page.getByText('We could not load the payment form. Try again.')).toBeVisible();
	});
});

const onItsWayMessage =
	'Your payment is on its way. A bank payment usually takes up to 4 business days to clear. This invoice will show as Paid then.';

describe('a payment on its way (#2225)', () => {
	it('stands in place of the pay form, and the server is never asked for a secret', async () => {
		await setupInvoice(asPaymentOnItsWay.respond);

		await expect.element(page.getByRole('status').filter({ hasText: onItsWayMessage })).toBeVisible();
		await expect.element(page.getByText('Payment on its way')).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
		expect(apiFetchWithSession).not.toHaveBeenCalledWith(expect.stringContaining('/payment'));
	});
});

describe('a bank payment that bounced after it was on its way (#3446)', () => {
	it('says nothing was taken above the pay form, which she can use again', async () => {
		await setupInvoice((path) => jsonResponse(path.endsWith('/payment') ? payment : bouncedInvoice));

		await expect.element(page.getByRole('alert').filter({ hasText: BANK_PAYMENT_BOUNCED_MESSAGE })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Pay $3,350.00' })).toBeVisible();
	});

	it('says nothing of a failure on an Invoice with no failed attempt', async () => {
		await setupInvoice(payable);

		await expect.element(page.getByRole('button', { name: 'Pay $3,350.00' })).toBeVisible();
		expect(page.getByText(BANK_PAYMENT_BOUNCED_MESSAGE).elements()).toHaveLength(0);
	});
});

/**
Where Stripe brings her back from a method that left the page.
*/
const returnedUrl = `${fixture.url}?payment_intent=pi_1&payment_intent_client_secret=pi_1_secret_x&redirect_status=succeeded`;

describe('coming back from a payment method that left the page (#2225)', () => {
	it("takes Stripe's query off the address and pays back to the bare page", async () => {
		await setupInvoice(payable, returnedUrl);

		await vi.waitFor(() => expect(replaceState).toHaveBeenCalledTimes(1));
		expect(String(defined(replaceState.mock.calls[0])[0])).toBe(fixture.url);
	});

	it('reads the real outcome from Stripe by the secret, never from redirect_status', async () => {
		await setupInvoice(payable, returnedUrl, { status: 'requires_payment_method' });

		await expect.element(page.getByText('Your payment did not go through. Try again.')).toBeVisible();
		expect(stripeDouble.stripe.retrievePaymentIntent).toHaveBeenCalledWith('pi_1_secret_x');
		await expect.element(page.getByRole('button', { name: 'Pay $3,350.00' })).toBeVisible();
	});

	it('says her payment was sent when it succeeded', async () => {
		await setupInvoice(payable, returnedUrl, { status: 'succeeded' });

		await expect
			.element(page.getByText('Your payment was sent. This invoice will show as Paid once it is confirmed.'))
			.toBeVisible();
	});

	it('says it is on its way when it is still processing', async () => {
		await setupInvoice(payable, returnedUrl, { status: 'processing' });

		await expect.element(page.getByRole('status').filter({ hasText: onItsWayMessage })).toBeVisible();
	});

	it('says it did not go through when Stripe cannot say', async () => {
		await setupInvoice(payable, returnedUrl, { error: { message: 'No such payment_intent' } });

		await expect.element(page.getByText('Your payment did not go through. Try again.')).toBeVisible();
	});

	it('says it did not go through when Stripe cannot be reached', async () => {
		await setupInvoice(payable, returnedUrl, 'unreachable');

		await expect.element(page.getByText('Your payment did not go through. Try again.')).toBeVisible();
	});

	it('leaves an address with no query as it is', async () => {
		await setupInvoice(payable);

		await expect.element(page.getByRole('button', { name: 'Pay $3,350.00' })).toBeVisible();
		expect(replaceState).not.toHaveBeenCalled();
		expect(stripeDouble.stripe.retrievePaymentIntent).not.toHaveBeenCalled();
	});
});

const receiptButton = () => page.getByRole('button', { name: 'Download payment receipt (PDF)' });
const receiptPath = '/api/portal/engagements/engagement-1/invoices/invoice-1/receipt';

async function setupReceipt(receipt: () => Promise<Response>) {
	const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
	onTestFinished(() => clicked.mockRestore());
	await setupInvoice((path) => (path === receiptPath ? receipt() : jsonResponse(paidReturnedInvoice)));
	return { clicked };
}

describe('the payment receipt of a paid Invoice (#3981)', () => {
	it('downloads under the Invoice number, from the keyboard', async () => {
		const { clicked } = await setupReceipt(() => Promise.resolve(new Response('%PDF')));
		await expect.element(receiptButton()).toBeVisible();

		await userEvent.tab();
		await expect.element(receiptButton()).toHaveFocus();
		await userEvent.keyboard('{Enter}');

		await vi.waitFor(() => expect(clicked).toHaveBeenCalledTimes(1));
		expect((clicked.mock.contexts[0] as HTMLAnchorElement).download).toBe(
			`payment-receipt-${paidReturnedInvoice.reference}.pdf`
		);
		expect(apiFetchWithSession).toHaveBeenCalledWith(receiptPath);
		expect(page.getByRole('alert').elements()).toHaveLength(0);
	});

	it.each([
		['with no signal', () => Promise.reject(new TypeError('Failed to fetch')), CONNECTION_PROBLEM],
		[
			'when the server refuses',
			() => Promise.resolve(Response.json({ code: 'FAILED_PRECONDITION', message: 'Not paid.' }, { status: 409 })),
			'Not paid.'
		],
		// eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the test is of a non-Error rejection
		['when no reason came back', () => Promise.reject('down'), 'We could not download your payment receipt. Try again.']
	])('says why it did not download %s, and can be pressed again', async (_when, receipt, words) => {
		const { clicked } = await setupReceipt(receipt);

		await receiptButton().click();

		await expect.element(page.getByRole('alert')).toHaveTextContent(words);
		await expect.element(receiptButton()).toBeEnabled();
		expect(clicked).not.toHaveBeenCalled();
	});

	it.each(['open', 'void', 'uncollectible'] as const)('is not offered on an Invoice that is %s', async (status) => {
		await setupInvoice(() => jsonResponse({ ...byHandInvoice, status }));

		await expect.element(page.getByRole('heading', { level: 1, name: `Invoice ${invoice.reference}` })).toBeVisible();
		expect(receiptButton().elements()).toHaveLength(0);
	});

	it('says why above the button, where a narrow screen shows it', async () => {
		await page.viewport(320, 640);
		await setupReceipt(() => Promise.reject(new TypeError('Failed to fetch')));

		await receiptButton().click();

		await expect.element(page.getByRole('alert')).toBeVisible();
		const alertBottom = page.getByRole('alert').element().getBoundingClientRect().bottom;
		expect(alertBottom).toBeLessThanOrEqual(receiptButton().element().getBoundingClientRect().top);
	});

	it('fits at 320px', async () => {
		await page.viewport(320, 640);
		await setupInvoice(asPaidAndReturned.respond);

		await expect.element(receiptButton()).toBeVisible();
		expect(sidewaysScroll()).toBeLessThanOrEqual(0);
	});
});

const sidewaysScroll = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;

describe('each way to pay, at 320px (ADR-0024)', () => {
	it('shows the Pay button on a by-card Invoice, with nothing off the side', async () => {
		await page.viewport(320, 640);
		await setupInvoice(payable);

		await expect.element(page.getByRole('button', { name: 'Pay $3,350.00' })).toBeVisible();
		expect(sidewaysScroll()).toBeLessThanOrEqual(0);
	});

	it('shows the Invoice number and that the Practice collects directly on a by-hand Invoice', async () => {
		await page.viewport(320, 640);
		await setupInvoice(asByHand.respond);

		await expect
			.element(page.getByText(`Your Practice collects this invoice directly. Quote invoice ${byHandInvoice.reference} when you pay.`))
			.toBeVisible();
		expect(sidewaysScroll()).toBeLessThanOrEqual(0);
	});

	it('shows that the Practice cannot take cards yet', async () => {
		await page.viewport(320, 640);
		await setupInvoice();

		await expect.element(page.getByRole('status')).toBeVisible();
		await expect.element(page.getByText('is not set up to take card payments yet', { exact: false })).toBeVisible();
		expect(sidewaysScroll()).toBeLessThanOrEqual(0);
	});
});
