import type { Comparison } from '../comparison.js';

// What Dubsado's own public pages say, read on 2026-12-11 (#3085). Copy
// and where each line came from: docs/copy/compare-dubsado.md.
export const comparison: Comparison = {
	tool: 'Dubsado',
	sources: {
		pricing: { url: 'https://www.dubsado.com/pricing', title: 'Dubsado pricing' },
		doula: { url: 'https://www.dubsado.com/industry/doulas', title: 'Dubsado for doulas' }
	},
	facts: [
		{
			text: 'The Starter plan is $335 a year and the Premier plan is $525 a year. The page lists no monthly price.',
			source: 'pricing'
		},
		{
			text: 'Both plans manage an unlimited number of clients and projects, so the price follows the plan and not the number of clients.',
			source: 'pricing'
		},
		{
			text: 'The free trial lasts 21 days, with full access to the Premier plan.',
			source: 'pricing'
		},
		{
			text: 'Scheduling and booking are on Premier and not on Starter. Both plans sync with your calendar.',
			source: 'pricing'
		},
		{
			text: 'Lead capture forms are 1 active form on Starter and unlimited on Premier.',
			source: 'pricing'
		},
		{
			text: 'Both plans include a client portal and a mobile app.',
			source: 'pricing'
		},
		{
			text: 'The page says 3 additional users are free, then lists 4 to 10 users at $25 a month, 11 to 20 at $45 and 21 to 30 at $60.',
			source: 'pricing'
		},
		{
			text: 'Its page for doulas is a doula\'s own account of her setup. It describes a proposal with a service agreement and her packages, an invoice with a payment plan, an intake questionnaire sent after booking, and automated emails sent at stages of a pregnancy.',
			source: 'doula'
		}
	],
	flatPrices: [
		{ label: 'Dubsado Starter', yearly: 335, source: 'pricing' },
		{ label: 'Dubsado Premier', yearly: 525, source: 'pricing' }
	],
	better: [
		"It has a scheduler on Premier and questionnaires for clients to fill in. In DoulaCloud a client can't book a visit or fill in an intake form.",
		'It has a mobile app. DoulaCloud has no app in an app store, and runs in the browser.',
		"Its page for doulas describes automated emails sent at stages of a pregnancy. DoulaCloud's list above has no such emails."
	],
	fit: [
		'DoulaCloud has a view of who is on call for each birth and which days nobody is, and a way to ask another doula in your practice to take a client.'
	]
};
