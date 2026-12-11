import type { Comparison } from '../comparison.js';

// What Doulado's own public pages say, read on 2026-12-11 (#3085). Copy
// and where each line came from: docs/copy/compare-doulado.md.
export const comparison: Comparison = {
	tool: 'Doulado',
	sources: {
		home: { url: 'https://doulado.co/', title: 'Doulado home page and pricing' },
		baa: { url: 'https://help.doulado.co/article/47-getting-a-signed-baa', title: 'Getting a signed BAA' },
		payments: { url: 'https://help.doulado.co/article/423-payment-processing', title: 'Payment processing' }
	},
	facts: [
		{
			text: 'The Starter plan is $19 a month and the HIPAA plan is $29 a month. A third plan, Impact, has custom pricing. The page mentions annual plans with 2 months free and lists no annual price.',
			source: 'home'
		},
		{
			text: 'Starter includes client management, scheduling, client messaging, documents, invoicing and payments, and lead forms.',
			source: 'home'
		},
		{
			text: 'The HIPAA plan adds claims submission, team management, booking pages, video appointments and client text notifications.',
			source: 'home'
		},
		{
			text: 'The page says it allows you to bill Medicaid and private insurance for doula care, and that claim features carry additional fees.',
			source: 'home'
		},
		{
			text: 'Its help article on getting a signed Business Associate Agreement (BAA) starts with subscribing to a compliant plan.',
			source: 'baa'
		},
		{
			text: 'Booking pages let a client book through the client portal or a direct link. They are on the HIPAA plan.',
			source: 'home'
		},
		{
			text: 'You can send document templates to clients to sign.',
			source: 'home'
		},
		{
			text: 'You can accept online payments through Stripe, or record payments received outside Doulado.',
			source: 'payments'
		}
	],
	flatPrices: [
		{ label: 'Doulado Starter at $19 a month, before any annual discount', yearly: 228, source: 'home' },
		{ label: 'Doulado HIPAA plan at $29 a month, before any annual discount', yearly: 348, source: 'home' }
	],
	better: [
		"If you bill Medicaid or private insurance, Doulado has claims submission on its HIPAA plan, and a help article on getting a signed BAA. DoulaCloud signs no BAA and has no claims submission, and its Terms ask you to tell me before your practice sends its first electronic claim.",
		"Doulado has booking pages where a client picks a time, and lead forms. In DoulaCloud a client can't book a visit or fill in an intake form.",
		'Doulado Starter and its HIPAA plan are flat monthly prices, and the arithmetic below shows how many clients a year it takes for a flat price to cost less.'
	],
	fit: [
		'DoulaCloud has a view of who is on call for each birth and which days nobody is, and a way to ask another doula in your practice to take a client.'
	]
};
