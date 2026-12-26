import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { invoiceEmails } from './invoiceEmails.js';

const sent = readFileSync(new URL('../../../api/internal/invoicenotice/copy.go', import.meta.url), 'utf8');

/*
 * `copy.go` builds a reminder's line from two pieces, so the words that join them
 * are looked for on their own.
 */
const REMINDER_LEAD = 'This is a reminder that ';

describe('the emails a Staff member sees before sending an Invoice', () => {
	it.each([1, 2])('are worded as the BFF sends them, for %i', (count) => {
		const emails = invoiceEmails(count, true);
		expect(emails.map(({ when }) => when)).toEqual(['Now', 'Reminder']);
		for (const { subject, lines, link } of emails) {
			expect(sent).toContain(`"${subject}"`);
			const said = lines.filter((line) => line !== link).map((line) => line.replace(REMINDER_LEAD, '').replace(/\.$/, ''));
			for (const line of said) expect(sent).toContain(line);
		}
		expect(sent).toContain(REMINDER_LEAD);
	});

	it('are one email where no reminder is set', () => {
		expect(invoiceEmails(1, false)).toHaveLength(1);
	});
});
