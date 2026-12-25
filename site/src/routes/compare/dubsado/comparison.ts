import type { Comparison } from '../comparison.js';

// What Dubsado's own public pages say, read on 2026-12-25 (#3085). Copy
// and where each line came from: docs/copy/compare-dubsado.md.
export const comparison: Comparison = {
	tool: 'Dubsado',
	sources: {
		pricing: { url: 'https://www.dubsado.com/pricing', title: 'Dubsado pricing' }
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
	billing: 'Dubsado charges by the year, busy or not.',
	better: [
		'You want a client to book a time with you. Its scheduler is on the Premier plan.',
		'You want forms a client fills in online. Starter has 1 active lead capture form, and Premier has no limit.',
		'You want a mobile app. Both plans include one.'
	],
	team: "Dubsado includes 3 additional users, then charges $25 a month for 4 to 10. On DoulaCloud, adding another doula to your practice doesn't change what you pay."
};
