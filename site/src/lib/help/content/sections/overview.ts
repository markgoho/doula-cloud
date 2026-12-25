import type { HelpSection } from '../../section.js';

export default {
	page: 'overview',
	purpose: [
		{ readers: ['work-alone'], text: 'Start your day here. It shows what is waiting on you, and what comes next.' },
		{ readers: ['run-a-team'], text: 'Start your day here. It shows who is on call tonight, and what is waiting on you.' },
		{ readers: ['on-a-team', 'contractor'], text: 'Start your day here. It shows what is waiting on you, and your next Visits.' }
	],
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: 'Overview for a doula who works alone. On call now has Elena Marchetti. Needs you has Aisha Rahman, Contract unsigned, open beside the list. Below are Notifications and three Visits.'
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: 'Overview for someone who runs a team. Tonight has five births, each with a Doula, then Doulas free. Needs you has eight rows, then Show 25 more. Lucia Montague, No Doula, is open beside the list. Below are Notifications, Needs a Doula and Visits.'
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: 'Overview for a doula on a team. Needs you has two rows, and Messages with Millie Boyd is open beside the list. Below are On call now, Notifications, Visits, Visit requests and Your requests.'
		},
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: 'Overview for a contractor. Needs you has Reese Bishop, Contract unsigned, open beside the list. Below are Notifications and two Visits.'
		}
	],
	parts: [
		{
			key: 'tonight',
			readers: ['work-alone', 'run-a-team'],
			heading: [
				{ readers: ['work-alone'], text: 'On call now' },
				{ readers: ['run-a-team'], text: 'Tonight' }
			],
			words: [
				{ readers: ['work-alone'], text: "These are the births you're on call for tonight. If a Client calls, press the name to open the care." },
				{ readers: ['run-a-team'], text: 'Each row is a birth, with the Doula to call if labor starts tonight. An orange one has nobody on call. Press it to put someone on.' },
				{ readers: ['run-a-team'], text: '**Doulas free** are the ones with no birth tonight, in case you need another pair of hands.' },
				'For the days after tonight, go to [On call](on-call).'
			],
			pictures: [
				{
					name: 'tonight',
					readers: ['run-a-team'],
					alt: 'Tonight. Casey Estrada, on call Rowan Petrosyan. Lucille Hartwell, on call Joss Adeyemi. Millie Boyd, on call Priya Raman.'
				}
			],
			notes: [
				{
					question: "Don't see it?",
					answer: [
						{ readers: ['work-alone'], text: "It shows up only when you're on call. [Births](on-call#births) has the day each one starts." },
						{ readers: ['run-a-team'], text: 'It shows up only when a birth is on call, or a Doula is away. With just one Doula at the Practice, it is called **On call now**.' }
					]
				}
			]
		},
		{
			key: 'needs-you',
			heading: 'Needs you',
			words: [
				{ readers: ['work-alone'], text: 'Here is everything waiting on you, most pressing first. It could be a new message, a Contract with no signature, an overdue Invoice, or time away today. For days away later on, look at [On call](on-call).' },
				{ readers: ['run-a-team'], text: 'Here is everything waiting on you, most pressing first. Births with no Doula come before messages, and messages before money.' },
				{ readers: ['on-a-team'], text: "Here is what's waiting on you, such as new messages, unsigned Contracts, and births you're covering tonight." },
				{ readers: ['contractor'], text: "Here is what's waiting on you, such as Offers to answer, new messages, and births you're covering tonight." },
				{ readers: ['work-alone', 'run-a-team'], text: 'Press a row to open it. You can often deal with it right there, such as sending a reply or recording a payment. Then the row goes away.' },
				{ readers: ['on-a-team'], text: 'Press a row to open it. You can often deal with it right there, such as sending a reply. Then the row goes away.' },
				{ readers: ['contractor'], text: 'Press a row to open it. You can often deal with it right there, such as sending a reply or saying yes to an Offer. Then the row goes away.' }
			],
			pictures: [
				{ name: 'contract', readers: ['work-alone'], alt: 'Aisha Rahman, unsigned, 23 weeks, due June 27. Sent February 21, not opened. The buttons are Remind Aisha and Open contract.' },
				{ name: 'invoice', readers: ['run-a-team'], alt: 'Alma Sutherland, 339 days overdue. $250.00, with the day it was sent and the day it was due. The buttons are Record payment and Open record.' },
				{ name: 'messages', readers: ['on-a-team'], alt: 'Millie Boyd, 37 weeks, due March 22. Messages, with two new ones from Millie, and a box to write back with a Send button.' },
				{ name: 'contract-contractor', readers: ['contractor'], alt: 'Reese Bishop, unsigned, 18 weeks, due July 28. Sent January 20, opened January 20. The buttons are Remind Reese and Open contract.' }
			],
			notes: [
				{
					readers: ['work-alone', 'run-a-team'],
					question: 'What is a **Consultation request**?',
					answer: 'Someone new filled in the form on your request link. [Requests](clients#requests) says what you can do with it.'
				},
				{
					readers: ['run-a-team'],
					question: { text: 'Does it say **Request to start**?', builtLabels: { 'Request to start': 'the words Request to start, a comma, then birth or postpartum' } },
					answer: 'A Doula wants to begin care with a Client, and an Owner or an Admin has to say yes first. Press **Review request**.'
				},
				{
					readers: ['run-a-team'],
					question: 'Did a Doula ask to come off a birth?',
					answer: 'It says who, and why if there is a reason. Press **Add a Doula** to find someone else, then **Remove**. Or, to keep an employee on, press **Keep on**.'
				},
				{
					readers: ['on-a-team', 'contractor'],
					question: 'Does it say **Nobody on call**?',
					answer: 'Only an Owner or an Admin can put someone on. Press the row to see if they have been told. If it doesn\'t say so, let one of them know.'
				},
				{
					readers: ['on-a-team', 'contractor'],
					question: "Can't cover a birth tonight after all?",
					answer: "Press the row, then **I can't do this one**. The Practice hears right away, but you stay on until an Owner or an Admin answers. [If you can't do this one](a-clients-care#cant-do-this-one) has more."
				},
				{
					readers: ['work-alone', 'run-a-team'],
					question: "Don't want to take cards?",
					answer: 'When you make your first Invoice, the app asks how Clients pay. Choose **By hand**, and **Card payments** leaves this list. [Stripe and invoices](settings/payments) has more.'
				},
				{
					question: 'Is there nothing here?',
					answer: [
						{ readers: ['work-alone', 'run-a-team'], text: "Then you're caught up. If your Practice has no Clients yet, start with [your first one](getting-started#add-your-first-client)." },
						{ readers: ['on-a-team', 'contractor'], text: "Then you're caught up. If you've only just joined, [Getting started](getting-started#find-your-work) says where your work will show up." }
					]
				}
			]
		},
		{
			key: 'on-call-now',
			readers: ['on-a-team'],
			heading: 'On call now',
			words: [
				"These are the births you're on call for tonight. The list is here only on a night you have one. A birth you're covering for someone else is under **Needs you** instead.",
				'[On call](on-call) has the days ahead, and who has the other births.'
			]
		},
		{
			key: 'your-nights',
			readers: ['contractor'],
			isOnScreen: false,
			heading: 'On call now',
			words:
				"On a night you're on call, a list of those births is here too. A birth you're covering for someone else is under **Needs you** instead. [On call](on-call) has the days ahead."
		},
		{
			key: 'notifications',
			heading: 'Notifications',
			words:
				'Press **Turn on notifications** to hear about new messages on this device. If you press **Close**, it stays away, and you can still turn them on in [Your account](your-account#notifications).'
		},
		{
			key: 'needs-a-doula',
			readers: ['run-a-team'],
			heading: 'Needs a Doula',
			words: 'These Visits have no Doula any more, often because someone left or came off a birth. Press **Schedule** for the ones with a date. Press a name for one with no date yet.'
		},
		{
			key: 'visits',
			heading: 'Visits',
			words: [
				{ readers: ['work-alone'], text: 'Your next three Visits, up to a week ahead. The rest are on your [Schedule](schedule).' },
				{ readers: ['run-a-team'], text: "The Practice's next three Visits, up to a week ahead. For the rest, and who is going, see the [Schedule](schedule)." },
				{ readers: ['on-a-team'], text: 'Your next three Visits, up to a week ahead. The rest are on the [Schedule](schedule).' },
				{ readers: ['contractor'], text: 'The next three Visits with your Clients, up to a week ahead. Another Doula on the birth may have one of them, so check the [Schedule](schedule).' },
				{ readers: ['work-alone', 'contractor'], text: 'When a Client asks for a Visit, you also get a **Visit requests** list. Press a name, and [give the Client a time](schedule#visit-requests).' },
				{ readers: ['run-a-team'], text: 'When Clients ask for Visits, you may also get a **Visit requests** list. It has your own Clients and the ones with no Doula. Press a name, and [give the Client a time](schedule#visit-requests).' },
				{ readers: ['on-a-team'], text: '**Visit requests** are from Clients who want to see you. Press a name, and [give the Client a time](schedule#visit-requests).' }
			]
		},
		{
			key: 'your-requests',
			readers: ['on-a-team'],
			heading: 'Your requests',
			words:
				"When you ask to start care with a Client, it's here until an Owner or an Admin answers. You see the answer once, the next time you open Overview. After that, look on the [Client's page](a-clients-page#care)."
		}
	],
	related: [
		{ to: 'clients' },
		{ to: 'on-call' },
		{ to: 'schedule', readers: ['work-alone', 'run-a-team', 'on-a-team'] },
		{ to: 'offers', readers: ['contractor'] }
	]
} satisfies HelpSection;
