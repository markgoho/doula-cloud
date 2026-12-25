import { expect, type APIRequestContext } from '@playwright/test';
import { bffUrl } from './bffUrl';
import { randomUUID } from './repeatableIds';
import { seedCashPayment, seedInvoice } from './stack';

export const SUPERBILL_CHARGE_CENTS = 50_000;
const PAID_CENTS = 90_000;

interface Seeded {
	practiceId: string;
	engagementId: string;
	staffHeaders: { Cookie: string };
}

export interface IssuedSuperbill {
	superbillId: string;
	invoiceId: string;
	paymentId: string;
}

/**
 * A paid Invoice with a cash Payment, and one issued Superbill charging
 * SUPERBILL_CHARGE_CENTS (#3394), the state a Client downloads a receipt in.
 */
export async function seedIssuedSuperbill(
	request: APIRequestContext,
	{ practiceId, engagementId, staffHeaders }: Seeded,
	reference: string
): Promise<IssuedSuperbill> {
	const invoiceId = seedInvoice(practiceId, engagementId, { status: 'paid', amountCents: PAID_CENTS, reference });
	const paymentId = seedCashPayment(invoiceId, PAID_CENTS);

	const started = await request.post(bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/superbills', { practiceId, engagementId }), { headers: staffHeaders });
	expect(started.status(), await started.text()).toBe(201);
	const { superbillId } = (await started.json()) as { superbillId: string };
	const replaced = await request.put(bffUrl('PUT /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}/lines', { practiceId, engagementId, superbillId }), {
		headers: staffHeaders,
		data: {
			lines: [
				{
					serviceDate: '2020-01-15',
					serviceType: 'prenatal',
					procedureCode: 'T1032',
					units: 4,
					placeOfService: '12',
					diagnosisCode: 'Z32.2',
					chargeCents: SUPERBILL_CHARGE_CENTS
				}
			]
		}
	});
	expect(replaced.status(), await replaced.text()).toBe(200);
	const issued = await request.post(bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/superbills/{superbillId}/issue', { practiceId, engagementId, superbillId }), {
		headers: { ...staffHeaders, 'Idempotency-Key': randomUUID() }
	});
	expect(issued.status(), await issued.text()).toBe(200);
	return { superbillId, invoiceId, paymentId };
}

/**
 * Refunds enough of the cash Payment to leave less paid than the Superbill
 * charges, which marks it out of date (#3398).
 */
export async function refundCashPayment(
	request: APIRequestContext,
	{ practiceId, staffHeaders }: Pick<Seeded, 'practiceId' | 'staffHeaders'>,
	{ invoiceId, paymentId }: Pick<IssuedSuperbill, 'invoiceId' | 'paymentId'>
): Promise<void> {
	const refund = await request.post(
		bffUrl('POST /api/practices/{practiceId}/invoices/{invoiceId}/payments/{paymentId}/refund', { practiceId, invoiceId, paymentId }),
		{
			headers: { ...staffHeaders, 'Idempotency-Key': randomUUID() },
			data: { amountCents: SUPERBILL_CHARGE_CENTS, method: 'cash' }
		}
	);
	expect(refund.status(), await refund.text()).toBe(201);
}
