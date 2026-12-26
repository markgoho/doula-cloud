/**
One email the Client gets, as it is shown before anything is sent.
*/
export interface InvoiceEmail {
	when: string;
	subject: string;
	lines: string[];
	link: string;
}

const oneLink = 'Link to the invoice'; // voice:ignore: the email's own words, as the BFF sends them
const severalLink = 'Link to the invoices'; // voice:ignore: the email's own words, as the BFF sends them
const unexpected = "If you weren't expecting this, you can safely ignore this email.";

const oneRaised: InvoiceEmail = {
	when: 'Now',
	subject: 'You have a new invoice', // voice:ignore: the email's own words, as the BFF sends them
	lines: ['Hello,', 'You have a new invoice waiting for you.', oneLink, unexpected], // voice:ignore: the email's own words, as the BFF sends them
	link: oneLink
};

const severalRaised: InvoiceEmail = {
	when: 'Now',
	subject: 'You have new invoices', // voice:ignore: the email's own words, as the BFF sends them
	lines: ['Hello,', 'You have new invoices waiting for you.', severalLink, unexpected], // voice:ignore: the email's own words, as the BFF sends them
	link: severalLink
};

const reminder: InvoiceEmail = {
	when: 'Reminder',
	subject: 'A reminder about your invoice', // voice:ignore: the email's own words, as the BFF sends them
	lines: ['Hello,', 'This is a reminder that you have an invoice to pay.', oneLink, "If you've already paid, you can ignore this email."], // voice:ignore: the email's own words, as the BFF sends them
	link: oneLink
};

/**
 * The emails about `count` Invoices, in the words `api/internal/invoicenotice/copy.go`
 * sends them in (`invoiceEmails.usage.spec.ts` holds the two together).
 */
export function invoiceEmails(count: number, hasReminder: boolean): InvoiceEmail[] {
	const now = count > 1 ? severalRaised : oneRaised;
	return hasReminder ? [now, reminder] : [now];
}
