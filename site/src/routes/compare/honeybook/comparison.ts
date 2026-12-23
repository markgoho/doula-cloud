import type { Comparison } from '../comparison.js';

// What HoneyBook's own public pages say, read on 2026-12-11 (#3085). Copy
// and where each line came from: docs/copy/compare-honeybook.md.
export const comparison: Comparison = {
	tool: 'HoneyBook',
	sources: {
		pricing: { url: 'https://www.honeybook.com/pricing?utm_source=doula.cloud&utm_medium=referral', title: 'HoneyBook pricing' },
		doula: { url: 'https://www.honeybook.com/doula-business-software?utm_source=doula.cloud&utm_medium=referral', title: 'HoneyBook for doulas' },
		hipaa: {
			url: 'https://help.honeybook.com/en/articles/8474713-hipaa-compliance-and-honeybook?utm_source=doula.cloud&utm_medium=referral',
			title: 'HIPAA compliance and HoneyBook'
		}
	},
	facts: [
		{
			text: 'The Starter plan is $29 a month billed yearly. The same page also shows $30 a month for Starter, so it lists two figures.',
			source: 'pricing'
		},
		{
			text: 'The page says you can add as many clients and projects as you need with any of its plans, so the price follows the plan and not the number of clients.',
			source: 'pricing'
		},
		{
			text: 'HoneyBook offers a free trial of 30 days, with no credit card required.',
			source: 'pricing'
		},
		{
			text: 'Starter includes proposals and contracts, and invoices and payments. The page also lists eSignatures on contracts and forms, and invoices on one-time, recurring or custom schedules.',
			source: 'pricing'
		},
		{
			text: 'Its page for doulas says its contracts are "created by attorneys specifically for doulas", and it offers templates for doula invoices, contracts, proposals, questionnaires and emails.',
			source: 'doula'
		},
		{
			text: 'A scheduler is listed under the Essentials plan, described as "Set and share your availability so clients can book your time."',
			source: 'pricing'
		},
		{
			text: 'HoneyBook offers an intake form you can customize, embed on your site, or send to clients directly.',
			source: 'doula'
		},
		{
			text: 'Live lead forms are up to 2 on Starter, up to 10 on Essentials and unlimited on Premium.',
			source: 'pricing'
		},
		{
			text: 'The client portal is on Starter and is described as a dedicated page to access files and project details.',
			source: 'pricing'
		},
		{
			text: 'Essentials lists up to 2 team members and Premium lists unlimited. Starter lists none.',
			source: 'pricing'
		},
		{
			text: 'HoneyBook has an app for iOS and Android.',
			source: 'doula'
		},
		{
			text: 'The page gives two card rates, "Card fees start at 2.7% + 10¢" and "Fees starting at 2.9% + 25¢", and a bank transfer fee of 1.5%.',
			source: 'pricing'
		},
		{
			text: 'Its help article says, "Currently, HoneyBook itself isn\'t HIPAA-compliant."',
			source: 'hipaa'
		}
	],
	flatPrices: [
		{ label: 'HoneyBook Starter at $29 a month billed yearly', yearly: 348, source: 'pricing' },
		{ label: 'HoneyBook Starter at $30 a month, as listed on its pricing page', yearly: 360, source: 'pricing' }
	],
	better: [
		"Its scheduler, on the Essentials plan, lets a client book a time with you. A client can also fill in an intake form online. DoulaCloud has a request link for your website. A client can't pick a time or fill in an intake form.",
		'HoneyBook has an app for iOS and Android. DoulaCloud has no app in an app store and runs in the browser.',
		'You get a free trial of 30 days. DoulaCloud gives a new practice its first three Credits free.'
	],
	fit: [
		"HoneyBook's pricing page lists team members by plan, with none on Starter, up to 2 on Essentials and unlimited on Premium. In DoulaCloud, adding another doula to your practice doesn't change what you pay."
	]
};
