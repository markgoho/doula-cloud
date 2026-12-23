import { TERMS, versionInForce, type LegalVersion } from '#lib/legal.js';
import { hasBaa, type Comparison } from '../comparison.js';

export function insuranceLine(terms: LegalVersion): string {
	const doulado =
		'If you bill Medicaid or private insurance, Doulado has claims submission on Premium, its HIPAA plan, and a help article on getting a signed BAA.';
	const ours = hasBaa(terms)
		? "If HIPAA covers your practice, DoulaCloud's Terms of Service include a BAA too."
		: "DoulaCloud doesn't sign a BAA or submit claims. Its Terms ask you to tell me before your practice sends its first electronic claim.";
	return `${doulado} ${ours}`;
}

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
			text: 'The Starter plan is $19 a month and the Premium plan (the one with HIPAA compliance) is $29 a month. A third plan, Impact, has custom pricing. The page mentions annual plans with 2 months free and lists no annual price.',
			source: 'home'
		},
		{
			text: 'Starter lists Unlimited Clients, Appointment Scheduling, Client Messaging, Documents & Templates, Files & Resources, Invoicing & Payments and Lead Forms.',
			source: 'home'
		},
		{
			text: 'Premium adds Claims Submission, Team Management, Booking Pages, Video Appointments and Client Text Notifications.',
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
			text: 'Booking pages let a client book through the client portal or a direct link. They are on Premium.',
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
		{ label: 'Doulado Premium at $29 a month, before any annual discount', yearly: 348, source: 'home' }
	],
	better: [
		insuranceLine(versionInForce(TERMS, new Date())),
		"Doulado has booking pages where a client picks a time, and lead forms. DoulaCloud has a request link for your website. A client can't pick a time or fill in an intake form.",
		'Doulado Starter and Premium are flat monthly prices, and the arithmetic below shows how many births a year it takes for a flat price to cost less.'
	],
	fit: [
		"Doulado's pricing page lists Team Management on Premium. In DoulaCloud, adding another doula to your practice doesn't change what you pay."
	]
};
