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
				"The Client gets an email with a link to sign in and see the Invoice. It doesn't say how much is owed, or that it's late. The Invoice then shows who sent the reminder, and when.",
				'A reminder can also go by itself, 3 days before the due date. Another can go 3 days after, if the Invoice is still unpaid. Press **Open record** to see the days on the Invoice. Press a reminder there to turn it on or off.'
			],
			pictures: [
				{ name: 'days', alt: 'Invoice INV-0004, $900, due March 14, with its days in a line. Sent February 21 by Maya Okonkwo. Reminder March 11, due March 14, and a reminder March 17, if unpaid. Neither reminder is on.' }
			],
			notes: [
				{
					question: 'No reminder button?',
					answer:
						"A Client gets one email a day about paying, and a new Invoice counts as one. There's no button while a payment is on its way. A Client who hasn't set up a sign-in can't get one either."
				},
				{
					question: 'Does it say **Reminder stopped**?',
					answer: 'Reminders that go by themselves stop when you record how the pregnancy ended. You can press one to turn it on again.'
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
					text: 'Once the Client has signed the [Contract](contracts), press **New Invoice** and pick that Client. It asks one question at a time.'
				},
				{
					readers: ['on-a-team'],
					text: "You do this on [A Client's care](a-clients-care), once the Client has signed the [Contract](contracts). Go to **Invoices** and press **Send an Invoice**. It asks one question at a time.",
					builtLabels: { 'Send an Invoice': 'the word Send, then an Invoice or another Invoice, on one button' }
				}
			],
			steps: [
				{ readers: ['work-alone', 'run-a-team'], text: 'Choose how the Client should pay what is left. It can be all at once, in 2 or 3 equal payments, or part of it now.' },
				{ readers: ['on-a-team'], text: 'Choose **All at once**, or **Part of it now** and how much.' },
				{ readers: ['work-alone', 'run-a-team'], text: 'Choose when it is due. If the Client pays in parts, it asks about each one.' },
				{ readers: ['on-a-team'], text: 'Choose when it is due.' },
				"It may ask about a reminder. Choose if the Client gets one 3 days before it's due, or 3 days after if it's still unpaid.",
				'Check your answers, then press the button that says **Send**, with the amount.'
			],
			pictures: [
				{
					name: 'how-to-pay-run-a-team',
					readers: ['work-alone', 'run-a-team'],
					alt: 'How should Imani pay the $350? The answers are All at once, 2 payments of $175, 3 payments of about $117, and Part of it now. The buttons are Continue and Cancel.'
				},
				{
					name: 'how-to-pay-on-a-team',
					readers: ['on-a-team'],
					alt: 'How should Imani pay the $350? The answers are All at once and Part of it now. The buttons are Continue and Cancel.'
				}
			],
			notes: [
				{
					question: 'What does the Client get?',
					answer: [
						{ readers: ['work-alone', 'run-a-team'], text: 'An email, with a link to sign in and see the Invoice. If you send several at once, there is still one email. To read it before you send, press **See the email**. If you chose a reminder, it says **See the emails** and has both.' },
						{ readers: ['on-a-team'], text: 'An email, with a link to sign in and see the Invoice. To read it before you send, press **See the email**. If you chose a reminder, it says **See the emails** and has both.' }
					]
				},
				{
					readers: ['work-alone', 'run-a-team'],
					question: 'Is the Client paying in parts?',
					answer: 'Each part is its own Invoice, with its own due date. If you choose **Part of it now**, it also asks when the rest is due. Choose **Not now** to send that one later.'
				},
				{
					question: 'Is the care sold by the hour?',
					answer: [
						{
							readers: ['work-alone', 'run-a-team'],
							text: 'Then it starts with the hours worked, already added up. To pick other days, press **Change** next to the dates, then **Show hours**. After that, choose **All at once** or **Another amount**.'
						},
						{
							readers: ['on-a-team'],
							text: 'Press **Bill hours worked**, and the app adds up the hours for you. To pick other days, press **Change** next to the dates, then **Show hours**. After that, choose **All at once** or **Another amount**.'
						}
					]
				},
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
					question: 'Does the button say **Create** instead?',
					answer: "Then the Client won't get an email, and the line above the button says why."
				},
				{ question: 'No button to send one?', answer: "If there's nothing left to bill, you won't see one. Otherwise, the line in its place says why, such as a Contract that isn't signed." }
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
				{ name: 'one-invoice', alt: 'Invoice INV-0004, $900, due March 14, with its menu open. The choices are Void and Write off.' }
			]
		}
	],
	related: [{ to: 'contracts' }, { to: 'a-clients-care' }, { to: 'settings', readers: ['work-alone', 'run-a-team'] }]
} satisfies HelpSection;
