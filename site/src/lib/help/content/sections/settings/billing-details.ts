import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/billing-details',
	purpose: 'The name and address on your receipts and Superbills.',
	parts: [
		{
			key: 'superbills',
			heading: 'What a Superbill is',
			words: "It's a receipt a Client can send to an insurer to ask for money back."
		},
		{
			key: 'ein',
			heading: 'Your EIN',
			words: 'An **EIN** is the tax number of a business. If you enter yours, it goes on every Superbill. Never put your Social Security number there.',
			notes: [
				{
					question: 'No **Billing NPI**?',
					answer: "That's a number for health care billing. If you never deal with insurance, leave it empty."
				}
			]
		}
	],
	related: [{ to: 'a-clients-care' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
