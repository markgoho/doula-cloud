import type { HelpSection } from '../../section.js';

export default {
	page: 'invoices',
	purpose: [
		{ readers: ['work-alone', 'run-a-team'], text: 'See who owes you, who is late and who has paid, and record a payment when it comes in.' },
		{ readers: ['on-a-team'], text: 'See who owes your Practice, who is late and who has paid.' }
	],
	notInMenu:
		"All Invoices isn't in your menu, because it has what every Client pays your Practice. If you need to know something about one, ask an Owner or an Admin. For a Client you're on, look at [A Client's care](a-clients-care). It has the day each Invoice is due and if it's paid, but not the amount. If there's still something to bill, you can send the Invoice there too.",
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: 'Invoices for a doula who works alone. Owed is $2,100.00: Elena Marchetti, $900.00, due March 14, and Simone Achterberg, $1,200.00, due March 29. Three are paid. The Invoice for Elena is open beside the list.'
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: 'Invoices for someone who runs a team. Owed is $14,615.00, and $5,725.00 of it is overdue. The Overdue list starts with Alma Sutherland, 339 days, $250.00, whose Invoice is open beside it with Record payment.'
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: 'Invoices for a doula on a team. Owed is $14,615.00, and $5,725.00 of it is overdue. The Overdue list starts with Alma Sutherland, 339 days, $250.00, whose Invoice is open beside it.'
		}
	],
	parts: [
		{
			key: 'who-owes-what',
			heading: 'Who owes what',
			words: [
				{
					readers: ['work-alone', 'run-a-team'],
					text: 'The total at the top is everything Clients still owe you. Anyone past the due date goes first, under **Overdue**, with how many days late the Invoice is.'
				},
				{
					readers: ['on-a-team'],
					text: 'The total at the top is everything Clients still owe your Practice. Anyone past the due date goes first, under **Overdue**, with how many days late the Invoice is.'
				},
				"Then come the ones that aren't due yet, and the ones that are paid. **Closed** has any that were voided or written off.",
				{
					readers: ['work-alone', 'run-a-team'],
					text: "To add up a year for your taxes, press **Any time** and pick this year or last year. The top then shows what came in, by the day each Invoice was paid. Refunds on those Invoices are there too, even ones you made in a later year. **Download CSV** gives you the list you're looking at as a spreadsheet."
				},
				{ readers: ['run-a-team'], text: "To see only one Doula's Clients, press **Any Doula** and pick a name. In a small team, each Doula has a box to press instead." },
				{ readers: ['on-a-team'], text: 'To see only your own Clients, press **You**.' }
			],
			notes: [
				{
					readers: ['on-a-team'],
					question: 'Did a Client hand you a check?',
					answer: 'Only an Owner or an Admin can record a payment, so let one of them know.'
				}
			]
		},
		{
			key: 'record-a-payment',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Record payment',
			words: [
				{ readers: ['work-alone'], text: 'A card or bank payment through Stripe marks the Invoice paid without you, and you get an email.' },
				{ readers: ['run-a-team'], text: 'A card or bank payment through Stripe marks the Invoice paid without you. Every Owner and Admin gets an email.' },
				'For cash, a check or anything else, record it here.'
			],
			steps: ['Press the Invoice in the list.', 'Press **Record payment**.', 'Enter the day you got the money and how it was paid.', 'Press **Continue**, check it, and press **Confirm and record**.'],
			pictures: [
				{ name: 'payment-work-alone', readers: ['work-alone'], alt: 'Record payment for Elena Marchetti, $900.00. It asks for the date received, the method and a note.' },
				{ name: 'payment-run-a-team', readers: ['run-a-team'], alt: 'Record payment for Alma Sutherland, $250.00. It asks for the date received, the method and a note.' }
			],
			notes: [
				{
					question: 'Does it say **Payment on its way**?',
					answer: "A bank payment is going through, which can take days. Until it's done, you can't record another payment, or void or write off the Invoice."
				}
			]
		},
		{
			key: 'send-a-reminder',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Send a reminder',
			// Nobody whose Invoice is open in the pictures can be sent one.
			isOnScreen: false,
			words: [
				"If an Invoice isn't paid yet, press it in the list, then **Send a reminder**. You can do it before the due date or after.",
				"The Client gets an email with a link to sign in and see the Invoice. It doesn't say how much is owed, or that it's late. The Invoice then shows who sent the reminder, and when."
			],
			notes: [
				{
					question: 'No reminder button?',
					answer:
						"A Client gets one email a day about paying, and a new Invoice counts as one. There's also no button while a payment is on its way."
				}
			]
		},
		{
			key: 'send-an-invoice',
			heading: 'Send an Invoice',
			isOnScreen: false,
			words: [
				{
					readers: ['work-alone', 'run-a-team'],
					text: "Once the Client has signed the [Contract](contracts), press **New Invoice** and pick that Client. That opens **Invoices** on the [Client's care](a-clients-care), with the amount and the due day ready to change."
				},
				{
					readers: ['work-alone', 'run-a-team'],
					text: 'When both are right, press **Send Invoice**.',
					builtLabels: { 'Send Invoice': 'the word Send or Create, then the word Invoice, on one button' }
				},
				{
					readers: ['on-a-team'],
					text: "You do this on [A Client's care](a-clients-care), once the Client has signed the [Contract](contracts). Go to **Invoices**, and you see what's left to bill."
				},
				{
					readers: ['on-a-team'],
					text: '**Send Invoice** sends one for all of it, right away. To bill less, or pick the day it is due, press **Change** first.',
					builtLabels: { 'Send Invoice': 'the word Send or Create, then the word Invoice, on one button' }
				},
				'For care sold by the hour, **Bill hours worked** adds up the hours for you. To pick other days, press **Change**, then **Show hours**.',
				'The Client gets an email, and signs in to see the Invoice.'
			],
			pictures: [
				{
					name: 'create',
					alt: 'Invoices for one Client. Owed $600.00, overdue since February 18. Billed $600.00 of the $950.00 fee. Left to bill $350.00, with a Send Invoice button. Change is open: amount to bill $350.00, due 30 days from today or on a date.'
				}
			],
			notes: [
				{
					question: 'Is this the first Invoice?',
					answer: [
						{
							readers: ['work-alone'],
							text: 'Before it goes out, you choose how Clients pay you: by card or bank through Stripe, or by hand. For Stripe, connect it in [Settings](settings/payments) first. You can change your answer there later.'
						},
						{
							readers: ['run-a-team'],
							text: 'Before it goes out, you choose how Clients pay your Practice: by card or bank through Stripe, or by hand. For Stripe, an Owner connects it in [Settings](settings/payments) first. An Owner can change the answer there later.'
						},
						{
							readers: ['on-a-team'],
							text: 'If nobody at your Practice has sent one, you first choose how Clients pay, through Stripe or by hand. That goes for every Client, so ask an Owner first. Only an Owner can change it later.'
						}
					]
				},
				{
					question: 'Does it say **Create Invoice** instead?',
					answer: "The very first Invoice can, because it asks how Clients pay. After that, it means the Client won't get an email, and the line under it says why."
				},
				{ question: 'No button to send one?', answer: "If there's nothing left to bill, you won't see one. Otherwise, the line in its place says why, such as a Contract that isn't signed." }
			]
		},
		{
			key: 'payment-schedule',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Set up a payment schedule',
			isOnScreen: false,
			words: [
				"If a Client is paying in parts, you can make all the Invoices at once. Each has its own due day. Press **Set up a payment schedule**, under what's left to bill.",
				'Say how many, and **Fill in equal amounts** does the math. Then press **Review the schedule**, check it, and create the Invoices. The Client gets one email for the whole set, not one for each.'
			],
			pictures: [
				{
					name: 'schedule',
					alt: 'Set up a payment schedule. Left to bill $350.00, in this schedule $350.00. Two equal Invoices are filled in, and Invoice 1 is $175.00, with a box for the day it is due.'
				}
			]
		},
		{
			key: 'fix-an-invoice',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Fix or cancel an Invoice',
			isOnScreen: false,
			words: [
				'Press **Open record**, then the three dots on the Invoice.',
				'**Void** is for one you sent by mistake. The amount goes back to what is left to bill, so you can send it again.',
				"**Write off** is for money you've decided not to collect. The Client owes nothing, and that amount can't be billed again.",
				'On a paid one, **Refund payment** is for money you are giving back. **Reverse payment** is for a check that bounced, and the Client owes it again.'
			],
			pictures: [
				{ name: 'one-invoice', alt: 'Invoice INV-0004, Owed, $900.00, with its menu open. The choices are Void and Write off.' }
			]
		}
	],
	related: [{ to: 'contracts' }, { to: 'a-clients-care' }, { to: 'settings', readers: ['work-alone', 'run-a-team'] }]
} satisfies HelpSection;
