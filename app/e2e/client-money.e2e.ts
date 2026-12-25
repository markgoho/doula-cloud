import { expect, test } from '@playwright/test';
import { bffUrl } from './bffUrl';
import { readFile } from 'node:fs/promises';
import { seedCashPayment, seedInvoice } from './stack';
import { enterPractice } from './auth';
import { openSection } from './recordSection';
import { refundCashPayment, seedIssuedSuperbill } from './superbill';
import { seedPortalClient, signInPortalClient } from './portalClient';

// #1564: a Client walks from the hub's one money line to her Invoices,
// opens one, and comes back. The Invoices are seeded straight into the
// database: the e2e stack has no Stripe, so nothing can raise one through
// the API. What is under test is the whole read path -- the BFF's
// Client-gated routes, RLS, and the screens -- not the words, which the
// component specs own.

test('a Client walks from the hub to an Invoice and back', async ({ page, request }) => {
	const { practiceId, engagementId, clientEmail } = await seedPortalClient(request, 'Riverside Doulas');
	seedInvoice(practiceId, engagementId, { reference: 'A4B2-0011', paymentIntentId: 'in_e2e_open' });
	seedInvoice(practiceId, engagementId, { status: 'paid', amountCents: 90_000, reference: 'INV-0002' });

	await signInPortalClient(page, request, clientEmail);
	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}$`));

	// The hub's figure, as the Invoices page's own summary row (#2038),
	// and a way through.
	const main = page.getByRole('main');
	await expect(main.getByText('$3,350.00').first()).toBeVisible();
	await main.getByRole('link', { name: 'Invoices $3,350.00 to pay' }).click();

	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}/invoices$`));
	await expect(page.getByRole('heading', { level: 1, name: 'Invoices' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'What you still owe' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'What you have paid' })).toBeVisible();
	// One Invoice to pay, so its own amount is the figure and no total repeats it.
	await expect(main.getByText('$3,350.00').first()).toBeVisible();

	await page.getByRole('link', { name: /A4B2-0011/ }).click();
	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}/invoices/[0-9a-f-]+$`));
	await expect(page.getByRole('heading', { level: 1, name: 'Invoice A4B2-0011' })).toBeVisible();
	await expect(page.getByText('Not yet paid')).toBeVisible();

	await page.getByRole('navigation', { name: 'Your care' }).getByRole('link', { name: 'Invoices', exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}/invoices$`));

	await page.getByRole('navigation', { name: 'Your care' }).getByRole('link', { name: 'Your care', exact: true }).click();
	await expect(page).toHaveURL(new RegExp(`/portal/engagements/${engagementId}$`));
});

test('a Client downloads the payment receipt of a paid Invoice, and her record says so', async ({ page, request }) => {
	const { practiceId, engagementId, clientEmail } = await seedPortalClient(request, 'Riverside Doulas');
	const invoiceId = seedInvoice(practiceId, engagementId, { status: 'paid', amountCents: 90_000, reference: 'INV-0005' });
	seedCashPayment(invoiceId, 90_000);

	await signInPortalClient(page, request, clientEmail);
	await page.goto(`/portal/engagements/${engagementId}/invoices/${invoiceId}`);
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download receipt (PDF)' }).click();
	const file = await download;

	expect(file.suggestedFilename()).toBe('payment-receipt-INV-0005.pdf');
	const pdf = await readFile(await file.path());
	expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
	await page.goto(`/portal/engagements/${engagementId}`);
	await page.getByText('History').click();
	await expect(page.getByText('Your payment receipt was downloaded.')).toBeVisible();
});

// #3394: a paid Invoice, an Owner issues a Superbill, and the Client
// downloads it from her money page as a "Receipt for insurance". A draft
// beside it never reaches her.
test('a Client downloads the Receipt for insurance an Owner issued', async ({ page, request }) => {
	const seeded = await seedPortalClient(request, 'Riverside Doulas');
	const { practiceId, engagementId, clientEmail, staffHeaders } = seeded;
	await seedIssuedSuperbill(request, seeded, 'INV-0003');
	const draft = await request.post(bffUrl('POST /api/practices/{practiceId}/engagements/{engagementId}/superbills', { practiceId, engagementId }), {
		headers: staffHeaders
	});
	expect(draft.status(), await draft.text()).toBe(201);

	await signInPortalClient(page, request, clientEmail);
	await page.goto(`/portal/engagements/${engagementId}/invoices`);

	await expect(page.getByRole('heading', { name: 'Receipt for insurance' })).toBeVisible();
	await expect(
		page.getByText('Send this to your insurer, or to your HSA or FSA. The insurer decides whether to pay you back.')
	).toBeVisible();
	await expect(page.getByRole('button', { name: /^Download receipt/ })).toHaveCount(1);

	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download receipt SB-0001 (PDF)' }).click();
	const file = await download;
	expect(file.suggestedFilename()).toBe('receipt-SB-0001.pdf');
});

// #3420: a Refund after issue leaves less paid than the Superbill charges
// (#3398). The Staff record marks it out of date, and the Client's receipt
// is withheld with the reason.
test('a Refund marks an issued Superbill out of date for Staff and the Client', async ({ page, request }) => {
	const seeded = await seedPortalClient(request, 'Riverside Doulas');
	const { practiceId, engagementId, clientEmail } = seeded;
	const issued = await seedIssuedSuperbill(request, seeded, 'INV-0004');
	await refundCashPayment(request, seeded, issued);

	await enterPractice(page.context(), page, seeded.staffHeaders, practiceId);
	await page.goto(`/practices/${practiceId}/engagements/${engagementId}`);
	await openSection(page, 'Superbills');
	await expect(
		page.getByText('A Refund or a reversed Payment left $400.00 paid, below the $500.00 these Superbills charge.')
	).toBeVisible();
	await expect(page.getByRole('listitem').filter({ hasText: 'SB-0001' }).getByText('Issued', { exact: true })).toBeVisible();

	await page.context().clearCookies();
	await signInPortalClient(page, request, clientEmail);
	await page.goto(`/portal/engagements/${engagementId}/invoices`);

	await expect(page.getByRole('heading', { name: 'Receipt for insurance' })).toBeVisible();
	await expect(
		page.getByText('Your receipt is out of date because of a refund or a changed payment. Ask your doula for a new one.')
	).toBeVisible();
	await expect(page.getByRole('button', { name: /^Download receipt/ })).toHaveCount(0);
});
