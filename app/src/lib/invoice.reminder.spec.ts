import { describe, expect, it, vi } from 'vitest';
import { invoiceReminderFacts, remindInvoice, type InvoiceReminding } from './invoice.js';
import { jsonResponse } from './testResponse.js';

const zone = 'America/New_York';
const said = (reminding: InvoiceReminding, canAct = true) =>
	invoiceReminderFacts(reminding, zone, canAct).map(({ value }) => value?.replace(/, 20\d\d/, ''));

describe('remindInvoice (#3299)', () => {
	it('POSTs to the remind action and returns what the Invoice now says', async () => {
		const answer = { reminded: { at: '2026-11-20T15:00:00Z', by: 'Renata Alvarez', delivery: 'queued' }, remindWithheld: 'reminded_today', canRemindOn: '2026-11-21' };
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(answer));

		await expect(remindInvoice(fetcher, 'practice-1', 'inv-1')).resolves.toEqual(answer);

		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/invoices/inv-1/remind', { method: 'POST' });
	});

	it('throws the refusal', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ message: 'A reminder for this Invoice is already on its way.' }, 409));

		await expect(remindInvoice(fetcher, 'practice-1', 'inv-1')).rejects.toThrow('A reminder for this Invoice is already on its way.');
	});
});

describe('invoiceReminderFacts', () => {
	it.each([
		['queued', 'Reminded Nov 20 by Renata Alvarez, on its way'],
		['sent', 'Reminded Nov 20 by Renata Alvarez'],
		['not_delivered', "Reminded Nov 20 by Renata Alvarez, didn't arrive"]
	] as const)('says who sent the last one, the day, and what became of it when it is %s', (delivery, words) => {
		expect(said({ reminded: { at: '2026-11-20T15:00:00Z', by: 'Renata Alvarez', delivery } })).toEqual([words]);
	});

	it.each([
		['reminded_today', ['Next reminder from Nov 21']],
		['emailed_today', []],
		['on_its_way', []],
		['not_invited', ['No reminders: not invited to the portal']],
		['invite_lost', ['No reminders: portal invite not open']],
		['not_joined', ['No reminders: portal invite not accepted yet']],
		['no_access', ['No reminders: no portal access']],
		['merged', ['No reminders: Client record joined with another']]
	] as const)('says what is in the way of the next one, to the reader who may send it: %s', (remindWithheld, words) => {
		const reminding: InvoiceReminding = { remindWithheld, ...(remindWithheld.endsWith('today') && { canRemindOn: '2026-11-21' }) };

		expect(said(reminding)).toEqual(words);
		expect(said(reminding, false)).toEqual([]);
	});

	it('says nothing on an Invoice that can be reminded and never was', () => {
		expect(said({ canRemind: true })).toEqual([]);
	});
});
