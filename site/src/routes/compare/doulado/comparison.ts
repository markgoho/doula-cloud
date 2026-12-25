import { TERMS, versionInForce, type LegalVersion } from '#lib/legal.js';
import { hasBaa, type Comparison } from '../comparison.js';

export function insuranceLine(terms: LegalVersion): string {
	const doulado =
		'You bill Medicaid or private insurance. Its Premium plan, $29 a month, has claims submission, with a fee for each claim, and a signed business associate agreement (BAA).';
	const ours = hasBaa(terms)
		? "DoulaCloud's Terms of Service include a BAA if HIPAA covers your practice."
		: "DoulaCloud doesn't sign a BAA or submit claims. If you send electronic claims some other way, DoulaCloud's Terms ask you to tell me before you start.";
	return `${doulado} ${ours}`;
}

// What Doulado's own public pages say, read on 2026-12-25 (#3085). Copy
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
		// The page says "2 Months Free" and prints no annual price, so ten months
		// of each. Left out, the count would lean toward DoulaCloud.
		{ label: 'Doulado Starter on an annual plan, if 2 months free means paying for 10', yearly: 190, source: 'home' },
		{ label: 'Doulado Starter at $19 a month', yearly: 228, source: 'home' },
		{ label: 'Doulado Premium on an annual plan, counted the same way', yearly: 290, source: 'home' },
		{ label: 'Doulado Premium at $29 a month', yearly: 348, source: 'home' }
	],
	billing: 'Doulado charges by the month, busy or not.',
	better: [
		insuranceLine(versionInForce(TERMS, new Date())),
		'You want a client to book a time with you. Its booking pages are on Premium.',
		'You want video appointments, or texts sent to your clients. Both are on Premium.'
	],
	team: "Doulado lists Team Management on Premium, so if there are two of you, compare the Premium price. On DoulaCloud, adding another doula to your practice doesn't change what you pay."
};
