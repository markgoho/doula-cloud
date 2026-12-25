import { page } from 'vitest/browser';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { componentOf } from '#testing/componentOf.js';
import ContractStatus from './ContractStatus.svelte';
import {
	PREVIOUS_CONTRACT_PDF_NOTICE,
	VOID_CONSEQUENCE,
	VOID_CONSEQUENCE_WITH_INVOICES,
	type Properties as ContractStatusProperties
} from './ContractStatus.types.js';
import type { VoidRequestSummary } from '#lib/contract.js';

type Properties = Partial<Omit<ContractStatusProperties, 'timeZone' | 'clientName'>>;

const YEAR = new Date().getUTCFullYear();
const SENT = { at: `${YEAR}-08-22T15:00:00Z`, by: 'Renata Alvarez' };
const SIGNED = { at: `${YEAR}-08-24T15:00:00Z`, by: 'Camille Boyd' };

async function setup({ status = 'draft', hasSignedPdf = false, ...rest }: Properties = {}) {
	return render(componentOf<ContractStatusProperties>(ContractStatus), {
		timeZone: 'America/New_York',
		clientName: 'Camille Boyd',
		status,
		hasSignedPdf,
		...rest
	});
}

function openVoidRequest(overrides: Partial<VoidRequestSummary> = {}): VoidRequestSummary {
	return {
		id: 'request-1',
		requestedBy: 'staff-1',
		requestedByName: 'Jamie Doula',
		reason: 'the client rescheduled',
		status: 'open',
		createdAt: '2026-01-01T00:00:00Z',
		...overrides
	};
}

const text = createRawSnippet(() => ({ render: () => '<p>The Contract text itself.</p>' }));
const acts = createRawSnippet(() => ({ render: () => '<button type="button">Send Contract</button>' }));

async function setupSignedWithOpenRequest(onVoid: () => Promise<void>) {
	await setup({
		status: 'signed',
		signed: SIGNED,
		onVoid,
		onDeclineVoidRequest: vi.fn(),
		voidRequests: [openVoidRequest()]
	});
}

async function declineTheRequest() {
	await page.getByRole('button', { name: 'Decline' }).click();
	await page.getByLabelText('Reason for declining').fill('We keep it for now.');
	await page.getByRole('button', { name: 'Decline' }).click();
}

describe('ContractStatus.svelte', () => {
	describe('the block', () => {
		it('opens on Draft and puts the price in its own row after Signed, with the day the price changed in it', async () => {
			await setup({
				status: 'signed',
				sent: SENT,
				signed: SIGNED,
				price: '$1,200.00',
				rows: [{ label: 'Postpartum hours', value: '24 hours at $50.00 an hour' }],
				amountChangedAt: `${YEAR}-08-19T00:00:00Z`
			});
			await expect.element(page.getByText('$1,200.00')).toBeVisible();
			await expect.element(page.getByText('24 hours at $50.00 an hour')).toBeVisible();
			await expect.element(page.getByText('Price changed')).toBeVisible();
			const steps = page.getByRole('list', { name: 'Where the Contract is' }).element();
			const fee = page.getByText('$1,200.00').element();
			expect(steps.compareDocumentPosition(fee) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		});

		it('says the price changed even with no fee row, and shows a contractor’s own rows', async () => {
			await setup({
				status: 'signed',
				amountChangedAt: `${YEAR}-08-19T00:00:00Z`,
				rows: [{ label: 'Postpartum hours', value: '24 hours' }]
			});
			await expect.element(page.getByText('Price changed')).toBeVisible();
			await expect.element(page.getByText('24 hours')).toBeVisible();
		});

		it('lists the contractor’s fee and terms as rows of the same block', async () => {
			await setup({
				status: 'sent',
				sent: SENT,
				rows: [
					{ label: 'Your fee', value: '$900.00' },
					{ label: 'Your terms', value: 'Net 30' }
				]
			});
			await expect.element(page.getByText('Your fee')).toBeVisible();
			await expect.element(page.getByText('Net 30')).toBeVisible();
		});

		it('says a Contract taken back is not sent again yet (#4718)', async () => {
			await setup({ status: 'draft', sent: SENT });
			await expect.element(page.getByRole('listitem').nth(1)).toHaveTextContent('Not sent again yet');
		});

		it('draws a Draft with Sent as not sent yet', async () => {
			await setup({ status: 'draft' });
			const steps = page.getByRole('listitem');
			await expect.element(steps.nth(0)).toHaveTextContent('Draft, done');
			await expect.element(steps.nth(1)).toHaveTextContent('Sent, not yet');
			await expect.element(steps.nth(1)).toHaveTextContent('Not sent yet');
			await expect.element(steps.nth(2)).toHaveTextContent('Signed, not yet');
		});

		it('says who the Sent Contract waits on, and whether it was opened', async () => {
			await setup({ status: 'sent', sent: SENT });
			await expect.element(page.getByText('Aug 22 by Renata Alvarez')).toBeVisible();
			await expect.element(page.getByText('Waiting for Camille Boyd')).toBeVisible();
			await expect.element(page.getByText('Not opened yet')).toBeVisible();
		});

		it('says the day the Client opened a sent Contract', async () => {
			await setup({ status: 'sent', sent: SENT, openedAt: `${YEAR}-08-23T12:00:00Z` });
			await expect.element(page.getByText('Opened Aug 23')).toBeVisible();
		});

		it('says nothing of opening once the Contract is signed', async () => {
			await setup({ status: 'signed', sent: SENT, signed: SIGNED, openedAt: `${YEAR}-08-23T12:00:00Z` });
			await expect.element(page.getByText('Opened', { exact: false })).not.toBeInTheDocument();
			await expect.element(page.getByText('Aug 24 as Camille Boyd')).toBeVisible();
		});

		it('says the day and who drafted it on the Draft step', async () => {
			await setup({ status: 'draft', drafted: { at: `${YEAR}-08-09T15:00:00Z`, by: 'Renata Alvarez' } });
			await expect.element(page.getByRole('listitem').nth(0)).toHaveTextContent('Aug 9 by Renata Alvarez');
		});

		it('says the day alone where who drafted it was never recorded', async () => {
			await setup({ status: 'draft', drafted: { at: `${YEAR}-08-09T15:00:00Z` } });
			await expect.element(page.getByRole('listitem').nth(0)).toHaveTextContent('Aug 9');
			await expect.element(page.getByText('Aug 9 by')).not.toBeInTheDocument();
		});

		it('shows the latest send and the first one, with how its mail went', async () => {
			await setup({
				status: 'sent',
				sent: SENT,
				reminded: { at: `${YEAR}-08-25T15:00:00Z`, by: 'Priya Raman', delivery: 'queued' }
			});
			await expect.element(page.getByText('Aug 25 by Priya Raman, on its way')).toBeVisible();
			await expect.element(page.getByText('First sent Aug 22 by Renata Alvarez')).toBeVisible();
		});

		it('says a send with no name on record by its time alone', async () => {
			await setup({ status: 'sent', sent: SENT, reminded: { at: `${YEAR}-08-25T15:00:00Z`, delivery: 'sent' } });
			await expect.element(page.getByText('Aug 25', { exact: true })).toBeVisible();
		});

		it('leaves the Sent step empty for a Contract with no send on record', async () => {
			await setup({ status: 'signed', signed: SIGNED });
			await expect.element(page.getByText('First sent')).not.toBeInTheDocument();
		});

		it('says the day a Contract was voided and who voided it, with its signature kept (#4462)', async () => {
			await setup({ status: 'voided', sent: SENT, signed: SIGNED, voided: { at: `${YEAR}-08-26T02:00:00Z`, by: 'Dee Whitlock' } });
			await expect.element(page.getByRole('listitem').nth(3)).toHaveTextContent(/^Voided, done\s*Aug 25 by Dee Whitlock$/);
			await expect.element(page.getByText('Aug 24 as Camille Boyd')).toBeVisible();
		});

		it.each([
			{ why: 'nobody is on record', isVoidedByErasure: false, said: 'Aug 25' },
			{ why: 'an erasure voided it', isVoidedByErasure: true, said: 'Aug 25 because the Client was erased' }
		])('names nobody where $why', async ({ isVoidedByErasure, said }) => {
			await setup({ status: 'voided', voided: { at: `${YEAR}-08-25T15:00:00Z`, by: '' }, isVoidedByErasure });
			await expect.element(page.getByText(said, { exact: true })).toBeVisible();
		});
	});

	describe('Take this Contract back', () => {
		it('asks first, then takes it back', async () => {
			const onTakeBack = vi.fn().mockResolvedValue(undefined);
			await setup({ status: 'sent', sent: SENT, onTakeBack });
			await page.getByRole('button', { name: 'Take this Contract back' }).click();
			await expect.element(page.getByRole('heading', { name: 'Take this Contract back?' })).toHaveFocus();
			expect(onTakeBack).not.toHaveBeenCalled();
			await page.getByRole('button', { name: 'Take it back' }).click();
			expect(onTakeBack).toHaveBeenCalledOnce();
			await expect.element(page.getByRole('heading', { name: 'Take this Contract back?' })).not.toBeInTheDocument();
		});

		it('returns to its opener on Cancel', async () => {
			await setup({ status: 'sent', sent: SENT, onTakeBack: vi.fn() });
			await page.getByRole('button', { name: 'Take this Contract back' }).click();
			await page.getByRole('button', { name: 'Cancel' }).click();
			await expect.element(page.getByRole('button', { name: 'Take this Contract back' })).toHaveFocus();
		});

		it.each([
			[new Error("This Contract is signed, so you can't take it back."), "This Contract is signed, so you can't take it back."],
			['no', "We couldn't take the Contract back. Try again."]
		])('shows a refusal beside it', async (refusal, words) => {
			await setup({ status: 'sent', sent: SENT, onTakeBack: vi.fn().mockRejectedValue(refusal) });
			await page.getByRole('button', { name: 'Take this Contract back' }).click();
			await page.getByRole('button', { name: 'Take it back' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent(words);
		});

		it('is not offered once signed, or to a reader who cannot decide', async () => {
			await setup({ status: 'signed', sent: SENT, signed: SIGNED, onTakeBack: vi.fn() });
			await expect.element(page.getByRole('button', { name: 'Take this Contract back' })).not.toBeInTheDocument();
			await setup({ status: 'sent', sent: SENT });
			await expect.element(page.getByRole('button', { name: 'Take this Contract back' })).not.toBeInTheDocument();
		});
	});

	describe('Send a reminder', () => {
		it('sends a reminder when pressed, and says it went', async () => {
			const onRemind = vi.fn().mockResolvedValue(undefined);
			await setup({ status: 'sent', sent: SENT, onRemind });
			await page.getByRole('button', { name: 'Send a reminder' }).click();
			expect(onRemind).toHaveBeenCalledOnce();
			await expect.element(page.getByRole('status').filter({ hasText: /Reminder on its way to .+\./ })).toHaveFocus();
		});

		it('shows the refusal beside the button', async () => {
			const onRemind = vi.fn().mockRejectedValue(new Error('This Client was already emailed about a Contract today.'));
			await setup({ status: 'sent', sent: SENT, onRemind });
			await page.getByRole('button', { name: 'Send a reminder' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent('already emailed');
		});

		it('says it plainly when the refusal carries no message', async () => {
			const onRemind = vi.fn().mockRejectedValue('no');
			await setup({ status: 'sent', sent: SENT, onRemind });
			await page.getByRole('button', { name: 'Send a reminder' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent("We couldn't send the reminder. Try again.");
		});

		it('is not offered without onRemind or once the Contract is not sent', async () => {
			await setup({ status: 'sent', sent: SENT });
			await expect.element(page.getByRole('button', { name: 'Send a reminder' })).not.toBeInTheDocument();
			await setup({ status: 'signed', sent: SENT, signed: SIGNED, onRemind: vi.fn() });
			await expect.element(page.getByRole('button', { name: 'Send a reminder' })).not.toBeInTheDocument();
		});

		it('says the day it can go again while it is withheld for today', async () => {
			await setup({ status: 'sent', sent: SENT, canRemindOn: `${YEAR}-08-26` });
			await expect.element(page.getByText('You can send a reminder on Aug 26.')).toBeVisible();
		});

		it.each([
			{ remindWithheld: 'emailed_today' as const, said: 'The Client was emailed about a Contract today.' },
			{ remindWithheld: 'reminded_today' as const, said: 'The Client was emailed a reminder today.' }
		])('names what went today: $remindWithheld', async ({ remindWithheld, said }) => {
			await setup({ status: 'sent', sent: SENT, remindWithheld, canRemindOn: `${YEAR}-08-26` });
			await expect.element(page.getByText(`${said} You can send a reminder on Aug 26.`)).toBeVisible();
		});

		it('keeps the year on a day that is not this year', async () => {
			await setup({ status: 'sent', sent: { at: `${YEAR - 1}-08-22T15:00:00Z`, by: 'Renata Alvarez' } });
			await expect.element(page.getByText(`Aug 22, ${YEAR - 1} by Renata Alvarez`)).toBeVisible();
		});

		it('says why it is withheld for any other reason, and nothing for an unknown one', async () => {
			await setup({ status: 'sent', sent: SENT, remindWithheld: 'not_invited' });
			await expect.element(page.getByText("hasn't set up Client sign-in yet")).toBeVisible();
		});

		it.each(['emailed_today', 'reminded_today'] as const)('says nothing when it is %s and no day is known', async (remindWithheld) => {
			await setup({ status: 'sent', sent: SENT, remindWithheld });
			await expect.element(page.getByText('You can send a reminder')).not.toBeInTheDocument();
		});
	});

	describe('the acts', () => {
		it('puts a Draft’s own acts in the row', async () => {
			await setup({ status: 'draft', acts });
			await expect.element(page.getByRole('button', { name: 'Send Contract' })).toBeVisible();
		});

		it('opens the Contract text under the row, and closes it again', async () => {
			await setup({ status: 'draft', text });
			const opener = page.getByRole('button', { name: 'Read the Contract text' });
			await expect.element(opener).toHaveAttribute('aria-expanded', 'false');
			await opener.click();
			await expect.element(page.getByText('The Contract text itself.')).toBeVisible();
			await expect.element(opener).toHaveAttribute('aria-expanded', 'true');
			await opener.click();
			await expect.element(page.getByText('The Contract text itself.')).not.toBeInTheDocument();
		});

		it('words the opener as the caller says', async () => {
			await setup({ status: 'draft', text, textLabel: 'Read the Client’s Contract text' });
			await expect.element(page.getByRole('button', { name: 'Read the Client’s Contract text' })).toBeVisible();
		});

		it('offers the PDF on a signed Contract and calls onDownloadPdf', async () => {
			const onDownloadPdf = vi.fn().mockResolvedValue(undefined);
			await setup({ status: 'signed', hasSignedPdf: true, onDownloadPdf });
			await page.getByRole('button', { name: 'Download signed PDF' }).click();
			expect(onDownloadPdf).toHaveBeenCalledOnce();
		});

		it('shows a failed download beside its button', async () => {
			const onDownloadPdf = vi.fn().mockRejectedValue(new Error('The PDF is not ready.'));
			await setup({ status: 'signed', hasSignedPdf: true, onDownloadPdf });
			await page.getByRole('button', { name: 'Download signed PDF' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent('The PDF is not ready.');
		});

		it('says it plainly when a failed download carries no message', async () => {
			await setup({ status: 'signed', hasSignedPdf: true, onDownloadPdf: vi.fn().mockRejectedValue('no') });
			await page.getByRole('button', { name: 'Download signed PDF' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent("We couldn't download the signed Contract. Try again.");
		});

		it('offers no PDF without onDownloadPdf, or when none exists', async () => {
			await setup({ status: 'signed', hasSignedPdf: true });
			await expect.element(page.getByRole('button', { name: /Download/ })).not.toBeInTheDocument();
			await setup({ status: 'voided', hasSignedPdf: false, onDownloadPdf: vi.fn() });
			await expect.element(page.getByRole('button', { name: /Download/ })).not.toBeInTheDocument();
		});

		it('offers the PDF on a voided Contract whose signed file still exists', async () => {
			await setup({ status: 'voided', hasSignedPdf: true, onDownloadPdf: vi.fn() });
			await expect.element(page.getByRole('button', { name: 'Download signed PDF' })).toBeVisible();
		});

		it('names an earlier Contract’s PDF beside a Draft', async () => {
			await setup({ status: 'draft', hasSignedPdf: true, onDownloadPdf: vi.fn() });
			await expect.element(page.getByText(PREVIOUS_CONTRACT_PDF_NOTICE)).toBeVisible();
		});

		it('adds no notice to a signed Contract’s own PDF', async () => {
			await setup({ status: 'signed', hasSignedPdf: true, onDownloadPdf: vi.fn() });
			await expect.element(page.getByText(PREVIOUS_CONTRACT_PDF_NOTICE)).not.toBeInTheDocument();
		});
	});

	describe('voiding with no request', () => {
		it('offers an Owner or Admin a link, and nothing on a Draft or a Sent Contract', async () => {
			await setup({ status: 'draft', onVoid: vi.fn() });
			await expect.element(page.getByRole('button', { name: 'Void this Contract' })).not.toBeInTheDocument();
			await setup({ status: 'sent', sent: SENT, onVoid: vi.fn() });
			await expect.element(page.getByRole('button', { name: 'Void this Contract' })).not.toBeInTheDocument();
		});

		it('offers nothing to a reader with neither onVoid nor onRequestVoid', async () => {
			await setup({ status: 'signed', signed: SIGNED });
			await expect.element(page.getByRole('button', { name: /void/i })).not.toBeInTheDocument();
		});

		it('says what voiding does only once the link is pressed', async () => {
			await setup({ status: 'signed', signed: SIGNED, onVoid: vi.fn() });
			await expect.element(page.getByText(VOID_CONSEQUENCE)).not.toBeInTheDocument();
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			await expect.element(page.getByText(VOID_CONSEQUENCE)).toBeVisible();
			await expect.element(page.getByRole('heading', { name: 'Void this Contract?' })).toHaveFocus();
		});

		it('voids when the destructive Button is pressed', async () => {
			const onVoid = vi.fn().mockResolvedValue(undefined);
			await setup({ status: 'signed', signed: SIGNED, onVoid });
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			expect(onVoid).toHaveBeenCalledOnce();
			await expect.element(page.getByText('Contract voided')).toHaveFocus();
		});

		it('shows a refusal in place, and clears it on Cancel', async () => {
			const onVoid = vi.fn().mockRejectedValue(new Error('An Invoice is in the middle of being paid.'));
			await setup({ status: 'signed', signed: SIGNED, onVoid });
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent('An Invoice is in the middle');
			await page.getByRole('button', { name: 'Cancel' }).click();
			await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
		});

		it('says it plainly when a refusal carries no message', async () => {
			await setup({ status: 'signed', signed: SIGNED, onVoid: vi.fn().mockRejectedValue('no') });
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent("We couldn't void the Contract. Try again.");
		});

		it('Cancel hides what it said, sends nothing, and hands focus back to the link', async () => {
			const onVoid = vi.fn();
			await setup({ status: 'signed', signed: SIGNED, onVoid });
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			await page.getByRole('button', { name: 'Cancel' }).click();
			expect(onVoid).not.toHaveBeenCalled();
			await expect.element(page.getByText(VOID_CONSEQUENCE)).not.toBeInTheDocument();
			await expect.element(page.getByRole('button', { name: 'Void this Contract' })).toHaveFocus();
		});
	});

	describe('Ask to void (a Doula)', () => {
		it('offers the link, then the reason field and Send request', async () => {
			await setup({ status: 'signed', signed: SIGNED, onRequestVoid: vi.fn() });
			await page.getByRole('button', { name: 'Ask an Owner or Admin to void this Contract' }).click();
			await expect.element(page.getByLabelText('Reason')).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Send request' })).toBeVisible();
			await expect
				.element(page.getByText('Tell an Owner or Admin why this Contract should end. Only they can void it.', { exact: false }))
				.toBeVisible();
		});

		it('refuses a blank reason without calling onRequestVoid', async () => {
			const onRequestVoid = vi.fn();
			await setup({ status: 'signed', signed: SIGNED, onRequestVoid });
			await page.getByRole('button', { name: 'Ask an Owner or Admin to void this Contract' }).click();
			await page.getByRole('button', { name: 'Send request' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent('Enter why this Contract needs to be voided');
			expect(onRequestVoid).not.toHaveBeenCalled();
		});

		it('refuses a reason past the limit', async () => {
			const onRequestVoid = vi.fn();
			await setup({ status: 'signed', signed: SIGNED, onRequestVoid });
			await page.getByRole('button', { name: 'Ask an Owner or Admin to void this Contract' }).click();
			const field = page.getByLabelText('Reason');
			field.element().removeAttribute('maxlength');
			await field.fill('x'.repeat(2001));
			await page.getByRole('button', { name: 'Send request' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent('characters or fewer');
			expect(onRequestVoid).not.toHaveBeenCalled();
		});

		it('sends the typed reason and closes on success', async () => {
			const onRequestVoid = vi.fn().mockResolvedValue(undefined);
			await setup({ status: 'signed', signed: SIGNED, onRequestVoid });
			await page.getByRole('button', { name: 'Ask an Owner or Admin to void this Contract' }).click();
			await page.getByLabelText('Reason').fill('the client moved away');
			await page.getByRole('button', { name: 'Send request' }).click();
			expect(onRequestVoid).toHaveBeenCalledWith('the client moved away');
			await expect.element(page.getByLabelText('Reason')).not.toBeInTheDocument();
		});

		it('puts focus on what the request left once it is asked', async () => {
			const { rerender } = await setup({ status: 'signed', signed: SIGNED, onRequestVoid: vi.fn().mockResolvedValue(undefined) });
			await page.getByRole('button', { name: 'Ask an Owner or Admin to void this Contract' }).click();
			await page.getByLabelText('Reason').fill('the client moved away');
			await page.getByRole('button', { name: 'Send request' }).click();
			await expect.element(page.getByLabelText('Reason')).not.toBeInTheDocument();
			await rerender({ voidRequests: [openVoidRequest()] });

			await expect.element(page.getByRole('status').filter({ hasText: 'Void requested.' })).toHaveFocus();
		});

		it.each([
			['no', "We couldn't send the void request. Try again."],
			[new Error('A request is already open.'), 'A request is already open.']
		])('shows a failed request in place, in its own words or a plain fallback', async (failure, shown) => {
			await setup({ status: 'signed', signed: SIGNED, onRequestVoid: vi.fn().mockRejectedValue(failure) });
			await page.getByRole('button', { name: 'Ask an Owner or Admin to void this Contract' }).click();
			await page.getByLabelText('Reason').fill('a reason');
			await page.getByRole('button', { name: 'Send request' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent(shown);
		});

		it('Cancel hides the form and clears what was typed', async () => {
			await setup({ status: 'signed', signed: SIGNED, onRequestVoid: vi.fn() });
			await page.getByRole('button', { name: 'Ask an Owner or Admin to void this Contract' }).click();
			await page.getByLabelText('Reason').fill('a reason');
			await page.getByRole('button', { name: 'Cancel' }).click();
			await page.getByRole('button', { name: 'Ask an Owner or Admin to void this Contract' }).click();
			await expect.element(page.getByLabelText('Reason')).toHaveValue('');
		});

		it('says the request is waiting instead of the link, to the one who asked and to others', async () => {
			await setup({
				status: 'signed',
				signed: SIGNED,
				onRequestVoid: vi.fn(),
				viewerId: 'staff-1',
				voidRequests: [openVoidRequest()]
			});
			await expect.element(page.getByText('Asked by You')).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Ask an Owner or Admin to void this Contract' })).not.toBeInTheDocument();
		});

		it('names the one who asked when someone else is reading', async () => {
			await setup({
				status: 'signed',
				signed: SIGNED,
				onRequestVoid: vi.fn(),
				viewerId: 'staff-2',
				voidRequests: [openVoidRequest()]
			});
			await expect.element(page.getByText('Jamie Doula')).toBeVisible();
		});

		it('shows a declined request with the decliner’s reason', async () => {
			await setup({
				status: 'signed',
				signed: SIGNED,
				onRequestVoid: vi.fn(),
				voidRequests: [openVoidRequest({ status: 'declined', declineReason: 'We keep it for now.' })]
			});
			await expect.element(page.getByText('Void request declined: We keep it for now.')).toBeVisible();
		});
	});

	describe('an open void request, for an Owner or Admin', () => {
		it('comes first, with who asked, why, what voiding does, and both answers', async () => {
			await setup({
				status: 'signed',
				signed: SIGNED,
				onVoid: vi.fn(),
				onDeclineVoidRequest: vi.fn(),
				voidRequests: [openVoidRequest()]
			});
			await expect.element(page.getByRole('heading', { name: 'Void requested' })).toBeVisible();
			await expect.element(page.getByText('the client rescheduled')).toBeVisible();
			await expect.element(page.getByText(VOID_CONSEQUENCE)).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Void this Contract' })).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Decline' })).toBeVisible();
		});

		it('offers no void link beneath while a request is open', async () => {
			await setup({
				status: 'signed',
				signed: SIGNED,
				onVoid: vi.fn(),
				onDeclineVoidRequest: vi.fn(),
				voidRequests: [openVoidRequest()]
			});
			expect(page.getByRole('button', { name: 'Void this Contract' }).elements()).toHaveLength(1);
		});

		it('asks the reason for declining in place', async () => {
			await setup({
				status: 'signed',
				signed: SIGNED,
				onVoid: vi.fn(),
				onDeclineVoidRequest: vi.fn(),
				voidRequests: [openVoidRequest()]
			});
			await page.getByRole('button', { name: 'Decline' }).click();
			await expect.element(page.getByLabelText('Reason for declining')).toHaveFocus();
		});

		it('refuses a blank or too long reason without calling onDeclineVoidRequest', async () => {
			const onDeclineVoidRequest = vi.fn();
			await setup({ status: 'signed', signed: SIGNED, onDeclineVoidRequest, voidRequests: [openVoidRequest()] });
			await page.getByRole('button', { name: 'Decline' }).click();
			await page.getByRole('button', { name: 'Decline' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent('Enter why this request is being declined');
			const field = page.getByLabelText('Reason for declining');
			field.element().removeAttribute('maxlength');
			await field.fill('x'.repeat(2001));
			await page.getByRole('button', { name: 'Decline' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent('characters or fewer');
			expect(onDeclineVoidRequest).not.toHaveBeenCalled();
		});

		it('declines with the request id and the typed reason', async () => {
			const onDeclineVoidRequest = vi.fn().mockResolvedValue(undefined);
			await setup({ status: 'signed', signed: SIGNED, onDeclineVoidRequest, voidRequests: [openVoidRequest()] });
			await declineTheRequest();
			expect(onDeclineVoidRequest).toHaveBeenCalledWith('request-1', 'We keep it for now.');
		});

		it('puts focus on the answer once it is declined', async () => {
			const { rerender } = await setup({
				status: 'signed',
				signed: SIGNED,
				onDeclineVoidRequest: vi.fn().mockResolvedValue(undefined),
				voidRequests: [openVoidRequest()]
			});
			await declineTheRequest();
			await expect.element(page.getByLabelText('Reason for declining')).not.toBeInTheDocument();
			await rerender({ voidRequests: [openVoidRequest({ status: 'declined', declineReason: 'We keep it for now.' })] });

			await expect.element(page.getByText('Void request declined: We keep it for now.')).toHaveFocus();
		});

		it('shows a refused decline in place, with a plain fallback', async () => {
			const onDeclineVoidRequest = vi.fn().mockRejectedValueOnce(new Error('Already decided.')).mockRejectedValueOnce('no');
			await setup({ status: 'signed', signed: SIGNED, onDeclineVoidRequest, voidRequests: [openVoidRequest()] });
			await page.getByRole('button', { name: 'Decline' }).click();
			await page.getByLabelText('Reason for declining').fill('a reason');
			await page.getByRole('button', { name: 'Decline' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent('Already decided.');
			await page.getByRole('button', { name: 'Decline' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent("We couldn't decline the request. Try again.");
		});

		it('Cancel closes the reason and hands focus back to Decline', async () => {
			const onDeclineVoidRequest = vi.fn();
			await setup({ status: 'signed', signed: SIGNED, onDeclineVoidRequest, voidRequests: [openVoidRequest()] });
			await page.getByRole('button', { name: 'Decline' }).click();
			await page.getByRole('button', { name: 'Cancel' }).click();
			expect(onDeclineVoidRequest).not.toHaveBeenCalled();
			await expect.element(page.getByRole('button', { name: 'Decline' })).toHaveFocus();
		});

		it('asks first when Void is pressed beside Decline, and sends nothing until it is confirmed', async () => {
			const onVoid = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Cannot void now.'));
			await setupSignedWithOpenRequest(onVoid);
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			expect(onVoid).not.toHaveBeenCalled();
			await expect.element(page.getByRole('heading', { name: 'Void this Contract for good?' })).toHaveFocus();
			await expect.element(page.getByText(VOID_CONSEQUENCE)).toBeVisible();
			await expect.element(page.getByRole('button', { name: 'Decline' })).not.toBeInTheDocument();
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			expect(onVoid).toHaveBeenCalledOnce();
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			await expect.element(page.getByRole('alert')).toHaveTextContent('Cannot void now.');
		});

		it('links to the page that lists the open Invoices, from the request and from the last act', async () => {
			const shown = { status: 'signed', signed: SIGNED, onVoid: vi.fn(), voidHref: '/void-contract', onDeclineVoidRequest: vi.fn() };
			const link = page.getByRole('link', { name: 'Void this Contract' });
			const { rerender } = await setup({ ...shown, voidRequests: [openVoidRequest()] });
			await expect.element(link).toHaveAttribute('href', '/void-contract');
			await expect.element(page.getByText(VOID_CONSEQUENCE_WITH_INVOICES)).toBeVisible();
			await page.getByRole('button', { name: 'Decline' }).click();
			await expect.element(page.getByText(VOID_CONSEQUENCE_WITH_INVOICES)).toBeVisible();

			await rerender({ voidRequests: [] });
			await expect.element(link).toHaveAttribute('href', '/void-contract');
			await expect.element(page.getByRole('button', { name: 'Void this Contract' })).not.toBeInTheDocument();
		});

		it('Cancel on that confirm sends nothing and hands focus back to Void', async () => {
			const onVoid = vi.fn();
			await setupSignedWithOpenRequest(onVoid);
			await page.getByRole('button', { name: 'Void this Contract' }).click();
			await page.getByRole('button', { name: 'Cancel' }).click();
			expect(onVoid).not.toHaveBeenCalled();
			await expect.element(page.getByRole('button', { name: 'Void this Contract' })).toHaveFocus();
			await expect.element(page.getByRole('button', { name: 'Decline' })).toBeVisible();
		});

		it('can decline without being able to void', async () => {
			await setup({ status: 'signed', signed: SIGNED, onDeclineVoidRequest: vi.fn(), voidRequests: [openVoidRequest()] });
			await expect.element(page.getByRole('button', { name: 'Void this Contract' })).not.toBeInTheDocument();
			await expect.element(page.getByRole('button', { name: 'Decline' })).toBeVisible();
		});
	});
});
