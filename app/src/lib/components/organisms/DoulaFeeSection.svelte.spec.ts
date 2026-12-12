import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import DoulaFeeSection from './DoulaFeeSection.svelte';
import type { DoulaFee } from '#lib/doulaFee.js';
import type { RecordPaymentInput } from '#lib/invoice.js';
import { RefusalError } from '#lib/formErrors.js';

const thisYear = new Date().getFullYear();

const unpaid: DoulaFee = {
	attachmentId: 'attachment-1',
	doulaName: 'Lena Vasquez',
	amountCents: 45_000,
	acceptedOn: `${thisYear}-01-27`
};

const paid: DoulaFee = {
	attachmentId: 'attachment-2',
	doulaName: 'Hana Kim',
	amountCents: 60_000,
	acceptedOn: `${thisYear}-01-02`,
	endedOn: `${thisYear}-01-14`,
	paid: {
		id: 'fee-payment-1',
		amountCents: 60_000,
		method: 'cash',
		note: 'At the office',
		paidOn: `${thisYear}-01-30`,
		recordedBy: 'Renata Alvarez',
		recordedAt: `${thisYear}-01-30T15:00:00Z`
	}
};

interface SetupOptions {
	fees?: DoulaFee[];
	onRecord?: (attachmentId: string, input: RecordPaymentInput) => Promise<void>;
	onRemove?: (attachmentId: string, paymentId: string, reason: string) => Promise<void>;
}

async function setup({
	fees = [paid, unpaid],
	onRecord = vi.fn().mockResolvedValue(undefined),
	onRemove = vi.fn().mockResolvedValue(undefined)
}: SetupOptions = {}) {
	await render(DoulaFeeSection, { fees, practiceTimezone: 'America/New_York', onRecord, onRemove });
	return { onRecord, onRemove };
}

describe('DoulaFeeSection', () => {
	it('draws a card per fee, headed by whether it is paid, with the days without a year', async () => {
		await setup();

		await expect.element(page.getByText('Not paid yet')).toBeVisible();
		await expect.element(page.getByText('Lena Vasquez', { exact: true })).toBeVisible();
		await expect.element(page.getByText('on this work since Jan 27')).toBeVisible();
		await expect.element(page.getByText('Hana Kim', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Jan 2 to Jan 14')).toBeVisible();
		await expect.element(page.getByText('Jan 30')).toBeVisible();
		await expect.element(page.getByText('Cash')).toBeVisible();
		await expect.element(page.getByText('At the office')).toBeVisible();
		await expect.element(page.getByText('Recorded by Renata Alvarez')).toBeVisible();
	});

	it('lists the unpaid fees first', async () => {
		await setup();

		const lena = page.getByText('Lena Vasquez', { exact: true }).element();
		const hana = page.getByText('Hana Kim', { exact: true }).element();
		expect(lena.compareDocumentPosition(hana) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('leaves the method out when it was another way, and the note when there is none', async () => {
		await setup({ fees: [{ ...paid, paid: { ...paid.paid!, method: 'other', note: undefined } }] });

		await expect.element(page.getByText('Recorded by Renata Alvarez')).toBeVisible();
		expect(page.getByText('Other').all()).toHaveLength(0);
		expect(page.getByText('At the office').all()).toHaveLength(0);
	});

	it('names the year on a day that is not this year', async () => {
		await setup({ fees: [{ ...unpaid, acceptedOn: '2019-10-27' }] });

		await expect.element(page.getByText('on this work since Oct 27, 2019')).toBeVisible();
	});

	// #2755: the section's first line.
	it.each([
		['nothing paid yet', [unpaid], 'Nothing paid yet.'],
		['some paid', [unpaid, paid], '1 of 2 paid.'],
		['all paid', [paid], 'All paid.']
	])('says how many fees are paid: %s', async (_case, fees, line) => {
		await setup({ fees });

		await expect.element(page.getByText(line)).toBeVisible();
	});

	it('says so when no Doula has a fee, and draws no card', async () => {
		await setup({ fees: [] });

		await expect.element(page.getByText('No Doula on this work has an agreed fee.')).toBeVisible();
		expect(page.getByRole('listitem').all()).toHaveLength(0);
	});

	it('says why a Doula on the work has no card, naming her', async () => {
		await render(DoulaFeeSection, {
			fees: [unpaid],
			doulasWithoutFee: ['Joss Okafor'],
			practiceTimezone: 'America/New_York',
			onRecord: vi.fn(),
			onRemove: vi.fn()
		});

		await expect
			.element(page.getByText('Only a fee agreed on an Offer is listed here. Joss Okafor has no agreed fee on this work.'))
			.toBeVisible();
	});

	it('names several Doulas without a fee in one sentence', async () => {
		await render(DoulaFeeSection, {
			fees: [unpaid],
			doulasWithoutFee: ['Joss Okafor', 'Bethany Kroll'],
			practiceTimezone: 'America/New_York',
			onRecord: vi.fn(),
			onRemove: vi.fn()
		});

		await expect.element(page.getByText(/Joss Okafor and Bethany Kroll have no agreed fee on this work\./)).toBeVisible();
	});

	it('says nothing of Doulas without a fee when every Doula holds one', async () => {
		await setup();

		await expect.element(page.getByText('Only a fee agreed on an Offer')).not.toBeInTheDocument();
	});

	it('opens Mark fee paid with focus in its first question', async () => {
		await setup();

		await page.getByRole('button', { name: 'Mark fee paid to Lena Vasquez' }).click();

		await expect.element(page.getByLabelText('Date paid')).toHaveFocus();
	});

	it('names whose fee each act is on', async () => {
		await setup();

		await expect.element(page.getByRole('button', { name: 'Mark fee paid to Lena Vasquez' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Remove payment to Hana Kim' })).toBeVisible();
	});

	it('records the whole fee as paid in a dialog, then says what it wrote', async () => {
		const { onRecord } = await setup();

		await page.getByRole('button', { name: 'Mark fee paid to Lena Vasquez' }).click();
		await expect.element(page.getByRole('heading', { name: 'Record paying Lena Vasquez $450.00' })).toBeVisible();
		await page.getByRole('radio', { name: 'Bank transfer' }).click();
		await page.getByLabelText('Date paid').fill('2026-10-01');
		await page.getByRole('button', { name: 'Continue' }).click();
		await page.getByRole('button', { name: 'Confirm and record' }).click();

		expect(onRecord).toHaveBeenCalledWith('attachment-1', { method: 'bank_transfer', paidOn: '2026-10-01' });
		await expect
			.element(page.getByRole('status').filter({ hasText: 'Recorded: Lena Vasquez paid $450.00 on Oct 1, 2026, by bank transfer.' }))
			.toBeVisible();
	});

	it('keeps Mark fee paid open on its questions, filled in, with the BFF’s words in a focused Notice on a 403', async () => {
		const onRecord = vi.fn().mockRejectedValue(new RefusalError('Only an Owner or Admin can record a fee.', undefined, 403));
		await setup({ onRecord });

		await page.getByRole('button', { name: 'Mark fee paid to Lena Vasquez' }).click();
		await page.getByRole('radio', { name: 'Check' }).click();
		await page.getByLabelText('Note (optional)').fill('Check 2041');
		await page.getByLabelText('Date paid').fill('2026-10-01');
		await page.getByRole('button', { name: 'Continue' }).click();
		await page.getByRole('button', { name: 'Confirm and record' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('Only an Owner or Admin can record a fee.');
		await expect.element(page.getByRole('alert')).toHaveFocus();
		await expect.element(page.getByLabelText('Note (optional)')).toHaveValue('Check 2041');
		await expect.element(page.getByLabelText('Date paid')).toHaveValue('2026-10-01');
		await expect.element(page.getByRole('radio', { name: 'Check' })).toBeChecked();
	});

	it('names the field the BFF refused, back on the questions, with the summary focused', async () => {
		const onRecord = vi.fn().mockRejectedValue(new RefusalError('refused', { paidOn: 'The date cannot be before the work began' }, 400));
		await setup({ onRecord });

		await page.getByRole('button', { name: 'Mark fee paid to Lena Vasquez' }).click();
		await page.getByRole('radio', { name: 'Check' }).click();
		await page.getByLabelText('Date paid').fill('2026-10-01');
		await page.getByRole('button', { name: 'Continue' }).click();
		await page.getByRole('button', { name: 'Confirm and record' }).click();

		await expect.element(page.getByLabelText('Date paid')).toHaveAccessibleDescription('The date cannot be before the work began');
		await expect.element(page.getByLabelText('Date paid')).toHaveValue('2026-10-01');
		await expect.poll(() => document.activeElement?.textContent).toContain('There is a problem');
	});

	it('refuses an empty date in its own words', async () => {
		await setup();

		await page.getByRole('button', { name: 'Mark fee paid to Lena Vasquez' }).click();
		await page.getByRole('radio', { name: 'Check' }).click();
		await page.getByLabelText('Date paid').fill('');
		await page.getByRole('button', { name: 'Continue' }).click();

		await expect.element(page.getByText('Enter the date the fee was paid').first()).toBeVisible();
	});

	it('cancels without recording, and returns focus to the button that opened it', async () => {
		const { onRecord } = await setup();

		await page.getByRole('button', { name: 'Mark fee paid to Lena Vasquez' }).click();
		await page.getByRole('button', { name: 'Cancel' }).click();

		expect(page.getByRole('heading', { name: 'Record paying Lena Vasquez $450.00' }).all()).toHaveLength(0);
		expect(onRecord).not.toHaveBeenCalled();
		await expect.element(page.getByRole('button', { name: 'Mark fee paid to Lena Vasquez' })).toHaveFocus();
	});

	it('removes a payment recorded by mistake, with a reason', async () => {
		const { onRemove } = await setup();

		await page.getByRole('button', { name: 'Remove payment to Hana Kim' }).click();
		await page.getByLabelText('Reason').fill('Paid to the wrong Doula');
		await page.getByRole('button', { name: 'Continue' }).click();
		await page.getByRole('button', { name: 'Confirm and remove' }).click();

		expect(onRemove).toHaveBeenCalledWith('attachment-2', 'fee-payment-1', 'Paid to the wrong Doula');
		await expect.element(page.getByRole('status').filter({ hasText: 'Payment to Hana Kim removed.' })).toBeVisible();
	});

	it('reads a refusal back onto the reason, and asks for one', async () => {
		const onRemove = vi.fn().mockRejectedValue(
			new RefusalError('reason cannot be blank', { reason: 'Enter a reason for removing this payment' })
		);
		await setup({ onRemove });

		await page.getByRole('button', { name: 'Remove payment to Hana Kim' }).click();
		await page.getByRole('button', { name: 'Continue' }).click();
		await expect.element(page.getByText('Enter a reason for removing this payment').first()).toBeVisible();

		await page.getByLabelText('Reason').fill('x');
		await page.getByRole('button', { name: 'Continue' }).click();
		await page.getByRole('button', { name: 'Confirm and remove' }).click();
		await expect.element(page.getByLabelText('Reason')).toBeVisible();
	});

	it.each([
		['a refusal that names no field', new Error('This payment has already been removed.'), 'This payment has already been removed.'],
		['a failure that is not an Error', 'offline', 'There is a problem with the service. Try again in a few minutes.']
	])('shows %s', async (_case, failure, message) => {
		await setup({ onRemove: vi.fn().mockRejectedValue(failure) });

		await page.getByRole('button', { name: 'Remove payment to Hana Kim' }).click();
		await page.getByLabelText('Reason').fill('Duplicate');
		await page.getByRole('button', { name: 'Continue' }).click();
		await page.getByRole('button', { name: 'Confirm and remove' }).click();

		await expect.element(page.getByRole('alert').filter({ hasText: message })).toBeVisible();
	});
});
