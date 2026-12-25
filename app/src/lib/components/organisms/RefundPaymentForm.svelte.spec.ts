import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import RefundPaymentForm from './RefundPaymentForm.svelte';
import { stripeRefundFeeWarning, type Invoice, type RefundPaymentInput } from '#lib/invoice.js';
import { RefusalError } from '#lib/formErrors.js';

const byHand: Invoice = {
	id: 'inv-1',
	contractId: 'contract-1',
	status: 'paid',
	amountCents: 50_000,
	currency: 'usd',
	createdAt: '2026-01-01T00:00:00Z',
	raisedOn: '2026-01-01',
	paidOn: '2026-01-05',
	dueOn: '2026-01-31',
	reference: 'INV-0001',
	refundedCents: 20_000,
	refundableCents: 30_000,
	reversible: false,
	daysOverdue: 0,
	paymentProcessing: false,
	billingMode: 'by_hand',
	activePaymentId: 'payment-1',
	activePaymentKind: 'manual'
};

const byCard: Invoice = { ...byHand, billingMode: 'stripe', activePaymentKind: 'stripe', refundedCents: 0, refundableCents: 50_000 };

async function setup(invoice: Invoice, onConfirm = vi.fn<(input: RefundPaymentInput) => Promise<void>>().mockResolvedValue()) {
	const onCancel = vi.fn();
	await render(RefundPaymentForm, { invoice, onConfirm, onCancel });
	return { onConfirm, onCancel };
}

const toCard = () => page.getByRole('radio', { name: 'To the card that paid' });
const anotherWay = () => page.getByRole('radio', { name: 'Back another way' });

describe('RefundPaymentForm hint', () => {
	it('says what a refund means under the heading when given a hint', async () => {
		await render(RefundPaymentForm, {
			invoice: byHand,
			hint: 'The money goes back to Camille. The Invoice stays paid.',
			onConfirm: vi.fn(),
			onCancel: vi.fn()
		});

		await expect.element(page.getByText('The money goes back to Camille. The Invoice stays paid.')).toBeVisible();
	});
});

const amountField = () => page.getByLabelText('Amount to refund (USD)');
const continueButton = () => page.getByRole('button', { name: 'Continue' });
const confirmButton = () => page.getByRole('button', { name: 'Confirm and refund' });
const checkOption = () => page.getByRole('radio', { name: 'Check' });

	async function confirmRefused(invoice: Invoice, rejection: unknown) {
		const onConfirm = vi.fn<(input: RefundPaymentInput) => Promise<void>>().mockRejectedValue(rejection);
		await setup(invoice, onConfirm);

		await amountField().fill('10');
		if (invoice === byHand) await checkOption().click();
		await continueButton().click();
		await confirmButton().click();
	}

	const summaryLink = (name: string) => page.getByRole('link', { name });

describe('RefundPaymentForm', () => {
	it('says how much is left to refund, net of earlier Refunds', async () => {
		await setup(byHand);

		await expect.element(page.getByText('Up to $300.00 is left to refund on this payment.')).toBeVisible();
	});

	describe('a Payment recorded by hand', () => {
		it('asks how the money went back, and sends the method and note', async () => {
			const { onConfirm } = await setup(byHand);

			await amountField().fill('125.50');
			await page.getByRole('radio', { name: 'Bank transfer' }).click();
			await page.getByLabelText('Note (optional)').fill('  sent to her account  ');
			await continueButton().click();

			await expect.element(page.getByText('$125.50')).toBeVisible();
			await expect.element(page.getByText('Bank transfer')).toBeVisible();
			expect(page.getByText(stripeRefundFeeWarning).all()).toHaveLength(0);
			await confirmButton().click();

			expect(onConfirm).toHaveBeenCalledWith({ amountCents: 12_550, method: 'bank_transfer', note: 'sent to her account' });
		});

		// #1913, ADR-0055: how the money went back is a question, so it
		// opens with nothing chosen.
		it('opens with no method chosen', async () => {
			await setup(byHand);

			for (const name of ['Check', 'Bank transfer', 'Cash', 'Other']) {
				await expect.element(page.getByRole('radio', { name })).not.toBeChecked();
			}
		});

		it('refuses Continue with no method chosen, names the question, and does not reach the review step', async () => {
			const { onConfirm } = await setup(byHand);

			await amountField().fill('10');
			await continueButton().click();

			await expect.element(page.getByRole('heading', { name: 'There is a problem' })).toBeVisible();
			await expect
				.element(page.getByRole('link', { name: 'Select how the money was refunded' }))
				.toHaveAttribute('href', '#refund-payment-method-check');
			await expect
				.element(page.getByRole('group', { name: 'How was the money refunded?' }))
				.toHaveTextContent('Select how the money was refunded');
			expect(confirmButton().all()).toHaveLength(0);
			expect(onConfirm).not.toHaveBeenCalled();
		});

		it('shows a dash for an empty note on review', async () => {
			await setup(byHand);

			await amountField().fill('10');
			await checkOption().click();
			await continueButton().click();

			await expect.element(page.getByText('—')).toBeVisible();
		});

		it('refuses "Other" with no note, on the Note field', async () => {
			await setup(byHand);

			await amountField().fill('10');
			await page.getByRole('radio', { name: 'Other' }).click();
			await continueButton().click();

			await expect.element(page.getByText('Enter a note for "Other"').first()).toBeVisible();
			expect(confirmButton().all()).toHaveLength(0);
		});
	});

	describe('a card Payment Stripe collected', () => {
		it('asks no method, warns that Stripe keeps its fee before she confirms, and sends only the amount', async () => {
			const { onConfirm } = await setup(byCard);

			expect(page.getByRole('radio').all()).toHaveLength(0);
			await amountField().fill('500');
			await continueButton().click();

			await expect.element(page.getByText(stripeRefundFeeWarning)).toBeVisible();
			await expect.element(page.getByText('Stripe, to the card that paid')).toBeVisible();
			await expect.element(page.getByText('Refunded by')).toBeVisible();
			await confirmButton().click();

			expect(onConfirm).toHaveBeenCalledWith({ amountCents: 50_000 });
		});
	});

	describe('the amount', () => {
		for (const [typed, why] of [
			['', 'empty'],
			['0', 'zero'],
			['-5', 'negative']
		] as const) {
			it(`refuses an amount that is ${why}, on the Amount field`, async () => {
				await setup(byHand);

				await amountField().fill(typed);
				await continueButton().click();

				await expect.element(page.getByText('Enter an amount to refund greater than $0.00').first()).toBeVisible();
				await expect.element(amountField()).toHaveAttribute('aria-invalid', 'true');
			});
		}

		it('refuses more than is left to refund', async () => {
			await setup(byHand);

			await amountField().fill('300.01');
			await continueButton().click();

			await expect.element(page.getByText('Amount to refund must be $300.00 or less').first()).toBeVisible();
		});
	});

	describe('a card Payment whose card refused a Refund', () => {
		const refused: Invoice = { ...byCard, refundableByHandCents: 20_000 };

		it('asks where the money goes, with nothing chosen, and refuses Continue without an answer', async () => {
			await setup(refused);

			await expect.element(toCard()).not.toBeChecked();
			await expect.element(anotherWay()).not.toBeChecked();
			await amountField().fill('10');
			await continueButton().click();

			await expect.element(summaryLink('Select where the money goes')).toHaveAttribute('href', '#refund-payment-route-card');
			expect(confirmButton().all()).toHaveLength(0);
		});

		it('sends it to the card again, up to all that is left', async () => {
			const { onConfirm } = await setup(refused);

			await toCard().click();
			await expect.element(page.getByText('Up to $500.00 is left to refund on this payment.')).toBeVisible();
			expect(checkOption().all()).toHaveLength(0);
			await amountField().fill('500');
			await continueButton().click();
			await expect.element(page.getByText('Stripe, to the card that paid')).toBeVisible();
			await confirmButton().click();

			expect(onConfirm).toHaveBeenCalledWith({ amountCents: 50_000 });
		});

		it('records it as returned another way, up to what the card refused', async () => {
			const { onConfirm } = await setup(refused);

			await anotherWay().click();
			await amountField().fill('200.01');
			await checkOption().click();
			await continueButton().click();
			await expect.element(page.getByText('Amount to refund must be $200.00 or less').first()).toBeVisible();

			await amountField().fill('200');
			await continueButton().click();
			expect(page.getByText(stripeRefundFeeWarning).all()).toHaveLength(0);
			await page.getByRole('button', { name: 'Change' }).click();
			await expect.element(anotherWay()).toHaveFocus();
			await continueButton().click();
			await confirmButton().click();

			expect(onConfirm).toHaveBeenCalledWith({ amountCents: 20_000, method: 'check', note: undefined });
		});
	});

	describe('a refusal from the BFF', () => {
		it('reads a field-level refusal back onto the form', async () => {
			await confirmRefused(
				byHand,
				new RefusalError('amountCents must be greater than zero', {
					amountCents: 'Enter an amount to refund greater than $0.00'
				})
			);

			await expect.element(amountField()).toHaveAttribute('aria-invalid', 'true');
			await expect
				.element(summaryLink('Enter an amount to refund greater than $0.00'))
				.toHaveAttribute('href', '#refund-payment-amount');
		});

		it('reads a method refusal back onto the question and into the summary', async () => {
			await confirmRefused(
				byHand,
				new RefusalError('method must be "check", "bank_transfer", "cash", or "other"', {
					method: 'Select how the money was refunded'
				})
			);

			await expect
				.element(summaryLink('Select how the money was refunded'))
				.toHaveAttribute('href', '#refund-payment-method-check');
		});

		it('reads a note refusal back onto the Note field and into the summary', async () => {
			await confirmRefused(
				byHand,
				new RefusalError('note is required when method is "other"', { note: 'Enter a note for "Other"' })
			);

			await expect.element(summaryLink('Enter a note for "Other"')).toHaveAttribute('href', '#refund-payment-note');
		});

		it('shows a refusal that names no field as a summary', async () => {
			await confirmRefused(byCard, new RefusalError('Stripe would not issue this refund.', undefined, 502));

			await expect.element(page.getByRole('alert')).toHaveTextContent('Stripe would not issue this refund.');
		});

		it('goes back to the questions on a 400 with what was typed kept and the summary focused', async () => {
			await confirmRefused(byHand, new RefusalError('refused', { amountCents: 'Amount is more than is left' }, 400));

			await expect.element(continueButton()).toBeVisible();
			await expect.element(amountField()).toHaveValue('10');
			await expect.element(checkOption()).toBeChecked();
			await expect.poll(() => document.activeElement?.textContent).toContain('There is a problem');
		});

		it('shows a 403 as a focused error Notice on the questions, with what was typed kept', async () => {
			await confirmRefused(byHand, new RefusalError('Only an Owner or Admin can refund a payment.', undefined, 403));

			await expect.element(page.getByRole('alert')).toHaveTextContent('Only an Owner or Admin can refund a payment.');
			await expect.element(page.getByRole('alert')).toHaveFocus();
			await expect.element(amountField()).toHaveValue('10');
			await expect.element(checkOption()).toBeChecked();
			await expect.element(continueButton()).toBeVisible();
		});

		it('falls back to a generic message when the call rejects with a non-Error', async () => {
			await confirmRefused(byCard, 'boom');

			await expect.element(page.getByRole('alert')).toHaveTextContent('There is a problem with the service. Try again in a few minutes.');
		});
	});

	it('puts the check step under its own heading when it has one', async () => {
		await render(RefundPaymentForm, { invoice: byHand, heading: 'Refund payment', onConfirm: vi.fn(), onCancel: vi.fn() });

		await amountField().fill('10');
		await checkOption().click();
		await continueButton().click();

		await expect.element(page.getByRole('heading', { level: 4, name: 'Check the payment' })).toBeVisible();
	});

	it('goes back to the form on Change, and hands Cancel to its caller', async () => {
		const { onCancel } = await setup(byHand);

		await amountField().fill('10');
		await checkOption().click();
		await continueButton().click();
		await expect.element(page.getByRole('heading', { name: 'Check the payment' })).toHaveFocus();
		await page.getByRole('button', { name: 'Change' }).click();
		await expect.element(amountField()).toHaveFocus();

		await page.getByRole('button', { name: 'Cancel' }).click();
		expect(onCancel).toHaveBeenCalledOnce();
	});
});
