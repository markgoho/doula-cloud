import type { Comparison } from '../comparison.js';

// What Dubsado's own public pages say, read on 2026-12-11 (#3085). Copy
// and where each line came from: docs/copy/compare-dubsado.md.
export const comparison: Comparison = {
	tool: 'Dubsado',
	sources: {
		pricing: { url: 'https://www.dubsado.com/pricing?utm_source=doula.cloud&utm_medium=referral', title: 'Dubsado pricing' }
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
			text: 'Both plans list "Form & email templates".',
			source: 'pricing'
		}
	],
	flatPrices: [
		{ label: 'Dubsado Starter', yearly: 335, source: 'pricing' },
		{ label: 'Dubsado Premier', yearly: 525, source: 'pricing' }
	],
	better: [
		"Dubsado has a scheduler on Premier and form templates. DoulaCloud has a request link for your website. A client can't pick a time or fill in an intake form.",
		'Dubsado has a mobile app. DoulaCloud has no app in an app store and runs in the browser.'
	],
	fit: [
		"Dubsado's pricing page says 3 additional users are free, then it is $25 a month for 4 to 10 users. In DoulaCloud, adding another doula to your practice doesn't change what you pay."
	]
};
