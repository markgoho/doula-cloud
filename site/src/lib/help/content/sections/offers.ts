import type { HelpSection } from '../../section.js';

export default {
	page: 'offers',
	isFinished: true,
	purpose: [
		{ readers: ['run-a-team'], text: "See which Offers you're waiting to hear about, and which births still need someone." },
		{ readers: ['on-a-team', 'contractor'], text: 'When your Practice asks if you can take a birth, you answer here.' }
	],
	notInMenu: {
		readers: ['work-alone'],
		text: "Offers isn't in your menu, because you're the only one on your Staff. It shows up when someone joins you. You're the Owner, so that's up to you: [invite someone](staff#invite) whenever you're ready. Until then, you can still [find a backup](on-call#find-a-backup) from On call."
	},
	screens: [
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: 'Offers for someone who runs a team. Waiting for an answer: Reese Calloway, asked of Fern Okada, and Tamsin Reyes, asked of Yolanda Prieto.'
		},
		{ name: 'screen-on-a-team', readers: ['on-a-team'], alt: 'Offers for a doula on a team. It says: You have no offers.' },
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: 'Offers for a contractor. To answer: one Offer for $500, with Accept and Decline. Closed: two older Offers, one declined and one expired.'
		}
	],
	parts: [
		{
			key: 'waiting',
			readers: ['run-a-team'],
			heading: 'Waiting for an answer',
			words: [
				'Each row is a birth, or postpartum care, where a Doula has yet to say yes or no. It shows who you asked, and how long that person has.',
				"A yes or a no doesn't send you an email, so check back here. Press a Client's name to see every Offer you've sent for it."
			],
			pictures: [
				{
					name: 'waiting',
					alt: 'Waiting for an answer. Reese Calloway, birth: Fern Okada, answer by March 9. Tamsin Reyes, birth: Yolanda Prieto, answer by March 9.'
				}
			],
			notes: [
				{
					question: 'Did a Doula say yes?',
					answer: 'It leaves this list, and that Doula is on the birth and on call for all of it. To share the days, go to [On call](on-call#births).'
				},
				{
					question: 'Do you take births too?',
					answer: 'An Offer made to you is at the top of this page, under **To answer**.'
				}
			]
		},
		{
			key: 'no-answer',
			readers: ['run-a-team'],
			isOnScreen: false,
			heading: 'No answer',
			words:
				'A birth moves here when nobody is left to answer: each Offer was declined, taken back, or ran out. It says which, so you know to [try someone else](offers#send-an-offer).'
		},
		{
			key: 'send-an-offer',
			readers: ['run-a-team'],
			isOnScreen: false,
			heading: 'Send an Offer',
			words: "A contractor has to say yes to a birth before going on it. You ask from that Client's care.",
			steps: [
				"Open the [Client's care](a-clients-care) and go to **Offers**.",
				'Press **Offer this work**.',
				'Choose a Doula at your Practice, or enter the email address of someone new.',
				'Choose who gets the work: **First Doula to say yes**, or **The Doula the family picks**.',
				'Enter the fee, if you pick a contractor, then the area and the due date. You can add terms, such as which days to cover.',
				'Press **Send Offer**.'
			],
			pictures: [
				{
					name: 'send',
					alt: "Offer this work. It asks who to offer it to, who gets this work, the fee, the Client's first initial, the general area, the due date and the terms. The button is Send Offer."
				}
			],
			notes: [
				{
					question: 'What happens next?',
					answer: 'The Doula gets an email and has 7 days to answer. You can ask several at once. When one is booked for the birth, the other Offers close.'
				},
				{
					question: 'Is the Doula new to you?',
					answer: 'Saying yes also adds that Doula to your [Staff](staff#roles), as a contractor.'
				},
				{
					question: 'No place to enter a fee?',
					answer: 'You picked an employee. Only a contractor gets a fee for each birth.'
				}
			]
		},
		{
			key: 'family-picks',
			readers: ['run-a-team'],
			isOnScreen: false,
			heading: 'When the family picks',
			words: [
				"Choose **The Doula the family picks** and enter the day the family will decide by. A Doula who says yes is free for the birth, but isn't on it yet.",
				"Under **Offers** in that Client's care, press **Show to the family** and the Client can see that Doula too. Once the family has picked, press the button to book that Doula. The other Offers close."
			],
			notes: [
				{
					question: 'Does the family need more time?',
					answer: 'If the day goes by with nobody booked, press **Set a new day** to ask the same Doulas again.'
				}
			]
		},
		{
			key: 'take-it-back',
			readers: ['run-a-team'],
			isOnScreen: false,
			heading: 'Take an Offer back',
			words: "Go to **Offers** in the Client's care and press **Withdraw** on it. It works until a Doula is booked for the birth, and you can always send a new one.",
			pictures: [
				{ name: 'sent', alt: 'Awaiting a decision until March 9. Yolanda Prieto, $450, offered March 2. First Doula to say yes. The button is Withdraw.' }
			]
		},
		{
			key: 'to-answer',
			readers: ['on-a-team', 'contractor'],
			heading: 'To answer',
			words: [
				{ readers: ['contractor'], text: "You get an email when there's an Offer for you, and it waits here. It has the fee, the area, the due date and what you'd do." },
				{ readers: ['on-a-team'], text: 'Most days this page is empty, because your Practice can put you on a birth without asking. When it does ask, you get an email, and the Offer waits here.' },
				{ readers: ['on-a-team'], text: "It has the area, the due date and what you'd do. There's no fee on it, since you're an employee." },
				"Press **Accept** and the birth is yours. You then see the Client's name, and a link to that Client's care.",
				"Can't do it? Press **Decline**. You can say why, and only Owners and Admins can read that."
			],
			pictures: [
				{
					name: 'to-answer',
					readers: ['contractor'],
					alt: 'To answer. $500, answer by March 9. Client R, South Wedge, due April 24. Backup for the birth, on call from 37 weeks, one prenatal visit. First Doula to say yes. The buttons are Accept and Decline.'
				}
			],
			notes: [
				{
					question: 'How long do you have?',
					answer: 'Up to 7 days. The Offer says when next to **Answer by**, and it closes by itself after that.'
				},
				{
					question: 'Does it say **First Doula to say yes**?',
					answer: 'Your Practice may have asked other Doulas too. Once one says yes, it closes for the rest.'
				},
				{
					question: "Does it say **I'm available**, not **Accept**?",
					answer:
						"The family is choosing. Your yes means you're free, and the birth is yours only if your Practice books you. Until then you can press **No longer available**."
				},
				{
					question: 'Did you change your mind?',
					answer: 'Tell an Owner or an Admin. After a no, your Practice can send you a new Offer.'
				}
			]
		},
		{
			key: 'your-work',
			readers: ['contractor'],
			isOnScreen: false,
			heading: 'Your work',
			words: "Every birth you said yes to is here, with your fee. Press one to see the terms, whether you've been paid, and a link to the Client's care.",
			pictures: [
				{
					name: 'your-work',
					alt: 'Your work. Morgan Grier, $450, due March 2027, paid March 2, opened to show the terms and a link to the birth. Below it, Reese Bishop, $450, due July 2027, payment not recorded yet.'
				}
			],
			notes: [
				{
					question: 'Paid, but it says **Payment not recorded yet**?',
					answer: 'Your Practice adds that by hand. Ask an Owner or an Admin to record it.'
				}
			]
		},
		{
			key: 'closed',
			readers: ['contractor'],
			heading: 'Closed',
			words:
				"Offers you can't answer any more are here, and each one says why. Maybe it ran out, or your Practice took it back, or someone else said yes first."
		},
		{
			key: 'after-you-answer',
			readers: ['on-a-team'],
			isOnScreen: false,
			heading: 'After you answer',
			words:
				"A birth you said yes to moves to **Your work**, with its terms and a link to the Client's care. The rest go under **Closed**, and each one says why."
		}
	],
	next: [{ to: 'on-call' }, { to: 'a-clients-care' }, { to: 'staff', readers: ['run-a-team'] }, { to: 'schedule', readers: ['on-a-team', 'contractor'] }]
} satisfies HelpSection;
