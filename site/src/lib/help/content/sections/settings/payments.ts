import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/payments',
	purpose: 'How Clients pay you, and how long they have.',
	parts: [
		{
			key: 'connect',
			heading: 'Connect to Stripe',
			words: [
				'To take cards and bank payments, you connect to Stripe. Stripe is the company that moves the money to your bank.',
				{ readers: ['work-alone'], text: 'It takes about 15 minutes. Have your phone and your bank details with you, and set up your [Website](settings/website) first.' },
				{ readers: ['run-a-team'], text: 'It takes about 15 minutes. The Owner who does it needs a phone and the bank details. Set up your [Website](settings/website) first.' },
				'Press **Connect Stripe** to start. When the status is **Taking payments**, Clients can pay you online.',
				{ readers: ['run-a-team'], text: 'Only an Owner can connect Stripe, or change how Clients pay.' }
			],
			pictures: [
				{ name: 'payments', alt: 'Stripe and invoices. How Clients pay: Card or bank, through Stripe. Payment terms: due 30 days after an Invoice is raised. Stripe status: Taking payments.' }
			],
			notes: [
				{
					question: 'When does the first money come?',
					answer: "Stripe often holds the first payment for 7 to 14 days. After that it's faster."
				},
				{
					readers: ['run-a-team'],
					question: 'Are you an Admin?',
					answer: "If Stripe isn't connected, press **Email the Practice Owners** to ask for it. You can do that once a week."
				},
				{
					question: 'Does Stripe need something?',
					answer: [
						{ readers: ['work-alone'], text: 'You get an email, and the status here says so.' },
						{ readers: ['run-a-team'], text: 'Every Owner gets an email, and the status here says so.' }
					]
				}
			]
		},
		{
			key: 'by-hand',
			heading: 'Paid by cash or check',
			words: [
				{ readers: ['work-alone'], text: 'You can do that without Stripe. When you make your first [Invoice](invoices#send-an-invoice), the app asks how Clients pay. Choose **By hand**, and [record each payment](invoices#record-a-payment) in the app as it comes. You can change it here later.' },
				{ readers: ['run-a-team'], text: 'You can do that without Stripe. When you make your first [Invoice](invoices#send-an-invoice), the app asks how Clients pay. Choose **By hand**, and [record each payment](invoices#record-a-payment) in the app as it comes. An Owner can change it here later.' }
			]
		},
		{
			key: 'payment-terms',
			heading: 'How long a Client has to pay',
			words: 'It starts at 30 days. If you change it, only new Invoices get the new time.'
		}
	],
	related: [{ to: 'invoices' }, { to: 'settings/rates' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
