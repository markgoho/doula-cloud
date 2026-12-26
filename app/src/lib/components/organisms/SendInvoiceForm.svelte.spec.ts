import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import SendInvoiceForm from './SendInvoiceForm.svelte';
import { RefusalError } from '#lib/formErrors.js';
import { keepTyped } from '#lib/typedForms.js';
import type { InvoiceAnswers, InvoicePlan, InvoicePlanFacts } from '#lib/invoicePlan.svelte.js';
import { fixToday } from '#testing/fixedToday.js';
import { planFacts, workedHours as hours } from '#testing/invoicePlan.js';

async function setup(facts: Partial<InvoicePlanFacts> = {}, onSend: (plan: InvoicePlan) => Promise<void> = () => Promise.resolve()) {
	const sent = vi.fn(onSend);
	const onCancel = vi.fn();
	await render(SendInvoiceForm, {
		facts: planFacts(facts),
		verb: 'Send',
		emailLine: 'Email to Millie Boyd now',
		onSend: sent,
		onCancel
	});
	return { onSend: sent, onCancel };
}

const heading = (name: string) => page.getByRole('heading', { name });
const pick = (name: string) => page.getByRole('radio', { name }).click();
const go = () => page.getByRole('button', { name: 'Continue' }).click();
const rows = () => page.getByRole('definition').elements().map((row) => row.textContent.trim()).filter((words) => words !== '' && !words.startsWith('Change'));

fixToday('2026-11-10');

describe('SendInvoiceForm.svelte', () => {
	it('opens on one question with nothing chosen, and stacks the answers above the next', async () => {
		await setup({ birthDue: '2027-01-20' });
		await expect.element(heading('How should Millie Boyd pay the $1,800?')).toHaveFocus();
		await expect.element(page.getByRole('radio', { name: 'All at once' })).not.toBeChecked();

		await pick('Part of it now');
		await go();
		await expect.element(heading('How much now?')).toHaveFocus();
		await page.getByLabelText('Amount (USD)').fill('600');
		await go();
		await expect.element(heading('When is the $600 due?')).toHaveFocus();
		await expect.element(page.getByText('$600 of $1,800', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('radio', { name: 'Not now' })).not.toBeInTheDocument();
		await pick('Another day');
		await go();
		await page.getByLabelText('Due on').fill('2026-12-23');
		await expect.element(page.getByText('Week 36')).toBeVisible();
		await go();
		await expect.element(heading('When is the other $1,200 due?')).toHaveFocus();
		await pick('Not now');
		await go();
		await page.getByRole('checkbox', { name: '3 days before' }).click();
		await go();

		await expect.element(heading('Check and send')).toHaveFocus();
		expect(rows()).toEqual(['$600 of $1,800', 'Dec 23, week 36', 'Not now', 'Dec 20']);
		await expect.element(page.getByRole('button', { name: 'Send $600 Invoice' })).toHaveAccessibleDescription('Email to Millie Boyd now');
	});

	it('says what is left to bill where only one Invoice can be sent at a time', async () => {
		await setup({ isOwnerOrAdmin: false, isEmailed: false });
		await pick('Part of it now');
		await go();
		await page.getByLabelText('Amount (USD)').fill('600');
		await go();
		await pick('In 7 days');
		await go();

		await expect.element(page.getByText('Left to bill after this')).toBeVisible();
		expect(rows()).toEqual(['$600', 'Nov 17', '$1,200']);
	});

	it('sends what was answered', async () => {
		const { onSend } = await setup();
		await pick('All at once');
		await go();
		await pick('In 7 days');
		await go();
		await go();
		await page.getByRole('button', { name: 'Send $1,800 Invoice' }).click();

		expect(onSend).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ invoices: [{ amountCents: 180_000, due: { dueOn: '2026-11-17' } }], reminders: [] }));
	});

	it('goes to an earlier answer from its Change, and back to the check', async () => {
		await setup({ isEmailed: false });
		await pick('All at once');
		await go();
		await pick('In 7 days');
		await go();
		await expect.element(page.getByText(/See the email/)).not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Change' }).nth(1).click();
		await expect.element(page.getByRole('radio', { name: 'In 7 days' })).toBeChecked();
		await pick('In 14 days');
		await go();

		await expect.element(page.getByText('Nov 24')).toBeVisible();
	});

	it('leaves on Cancel from the first question and from a later one, and never offers Back', async () => {
		const { onCancel } = await setup();
		await page.getByRole('button', { name: 'Cancel' }).click();
		await pick('All at once');
		await go();
		await expect.element(heading('When is it due?')).toBeVisible();
		await page.getByRole('button', { name: 'Cancel' }).click();

		expect(onCancel).toHaveBeenCalledTimes(2);
		await expect.element(page.getByText('Back', { exact: true })).not.toBeInTheDocument();
	});

	it('refuses an empty answer on the question, with a way to it', async () => {
		await setup();
		await go();

		await expect.element(page.getByRole('alert').getByRole('link', { name: 'Select how Millie Boyd should pay' })).toBeVisible();
		await expect.element(page.getByRole('group', { name: 'How should Millie Boyd pay the $1,800?' })).toHaveTextContent('Select how Millie Boyd should pay');
	});

	it('takes its answers back after the tab is loaded again', async () => {
		const answers: InvoiceAnswers = { how: 'all', part: '', dues: [{ choice: undefined, typed: '' }], reminders: [], isRemindersAnswered: false, current: 'due-0' };
		keepTyped(`form:${location.pathname}:send-invoice`, answers);

		await setup();

		await expect.element(heading('When is it due?')).toBeVisible();
		await expect.element(page.getByText('$1,800', { exact: true })).toBeVisible();
	});

	it('asks how the Practice bills the first time', async () => {
		await setup({ billingMode: undefined });

		await expect.element(heading('How does this Practice bill Clients?')).toBeVisible();
		await expect.element(page.getByText('You answer this one time. A Practice Owner can change it later in Settings.')).toBeVisible();
		await pick('By hand');
		await go();
		await expect.element(heading('How should Millie Boyd pay the $1,800?')).toBeVisible();
	});

	it('shows every email before anything is sent', async () => {
		await setup({ lastReminders: ['before'] });
		await pick('All at once');
		await go();
		await pick('In 30 days');
		await go();
		await expect.element(page.getByRole('checkbox', { name: '3 days before' })).toBeChecked();
		await go();
		await page.getByText('See the emails').click();

		await expect.element(page.getByRole('article', { name: 'Now: You have a new invoice' })).toBeVisible();
		await expect.element(page.getByRole('article', { name: 'Reminder: A reminder about your invoice' })).toBeVisible();
	});

	it('says why it was not sent, and can send again', async () => {
		const { onSend } = await setup({ leftCents: undefined, isEmailed: false }, () => Promise.reject(new RefusalError('This Contract is not signed.')));
		await pick('In 7 days');
		await go();
		const send = page.getByRole('button', { name: 'Send Invoice' });
		await send.click();
		await expect.element(page.getByRole('alert')).toHaveTextContent('This Contract is not signed.');
		await send.click();

		await vi.waitFor(() => expect(onSend).toHaveBeenCalledTimes(2));
	});
});

describe('SendInvoiceForm.svelte for the hours worked (#4285)', () => {
	it('shows the hours first, with the days one press away', async () => {
		const loadHours = vi.fn().mockResolvedValue(hours);
		await setup({ loadHours });

		await expect.element(page.getByText('4 hours, daytime')).toBeVisible();
		await expect.element(page.getByText('All not billed yet')).toBeVisible();
		await page.getByRole('button', { name: 'Change' }).click();
		await page.getByLabelText('From').fill('2026-11-01');
		await page.getByLabelText('To', { exact: true }).fill('2026-11-07');
		await page.getByRole('button', { name: 'Show hours' }).click();

		expect(loadHours).toHaveBeenLastCalledWith({ from: '2026-11-01', to: '2026-11-07' });
		await expect.element(page.getByText('Nov 1, 2026 to Nov 7, 2026')).toBeVisible();
		await go();
		await expect.element(heading('How should Millie Boyd pay the $140?')).toBeVisible();
	});

	it('says what is wrong with the days', async () => {
		const loadHours = vi.fn().mockResolvedValueOnce(hours).mockRejectedValue(new RefusalError('x', { from: 'Bad first day', to: 'Bad last day' }));
		await setup({ loadHours });
		await page.getByRole('button', { name: 'Change' }).click();
		await page.getByLabelText('From').fill('2026-12-09');
		await go();

		await expect.element(page.getByRole('link', { name: 'Bad first day' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Bad last day' })).toBeVisible();
	});

	it('offers no way on where there are no hours', async () => {
		const none = { visits: [], missing: [], totals: [], hoursCents: 0, amountCents: 0, unbilledCents: 180_000 };
		await setup({ loadHours: vi.fn().mockResolvedValue(none) });

		await expect.element(heading('No hours to bill')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
	});

	it('says the hours could not be read', async () => {
		await setup({ loadHours: vi.fn().mockRejectedValue(new Error('down')) });

		await expect.element(page.getByRole('alert')).toHaveTextContent('down');
		await expect.element(page.getByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
	});

	it('says it is loading while the hours are read', async () => {
		await setup({ loadHours: () => new Promise(() => {}) });

		await expect.element(page.getByRole('status', { name: 'Loading the hours worked' })).toBeInTheDocument();
	});
});
