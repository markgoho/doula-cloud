import type { HelpSection } from '../../section.js';

export default {
	page: 'offers',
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
				"A yes or a no doesn't send you an email, so check back here. Press a Client's name to see every Offer you've sent for that care."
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
					answer: 'It leaves this list. With **First Doula to say yes**, that Doula is now on the birth, and on call for all of it. If you sent the Offer to [fill a gap](on-call#fill-a-gap), that Doula is on call only for those days. You can share out the days in [On call](on-call#births). If [the family picks](offers#family-picks), nobody is on the birth until you book someone.'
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
				'A birth moves here when you asked around, but it has no Doula and nobody is left to answer. Maybe each Offer was declined or ran out, or the Doula you had came off the birth. It says which, so you know to [try someone else](offers#send-an-offer).'
		},
		{
			key: 'send-an-offer',
			readers: ['run-a-team'],
			isOnScreen: false,
			heading: 'Send an Offer',
			words: "A contractor has to say yes to a birth before going on it. You ask from that Client's care.",
			steps: [
				"Open the [Client's care](a-clients-care) and go to **Offers**.",
				'Press **Offer to a Doula**.',
				'Choose a Doula at your Practice, or enter the email address of someone new.',
				'Choose how the Doula is chosen: **First Doula to say yes**, or **The Doula the family picks**.',
				'Enter the fee, if you ask a contractor or someone new. Then enter the area and the due date. You can add terms, such as how many visits to make.',
				'Press **Send Offer**.'
			],
			pictures: [
				{
					name: 'send',
					alt: "Offer to a Doula. It asks who gets the Offer, how the Doula is chosen, the fee, the Client's first initial, the general area, the due date and the terms. The button is Send Offer."
				}
			],
			notes: [
				{
					question: 'What happens next?',
					answer: 'The Doula gets an email and has 7 days to answer, or less if the family decides sooner. You can ask several at once. When one is booked for the birth, the other Offers close.'
				},
				{
					question: 'Is the Doula new to you?',
					answer: 'The email has a link to the Offer. To say yes, that Doula joins your Practice first, and is then in your [Staff](staff#roles) as a contractor.'
				},
				{
					question: "Doesn't it ask how the Doula is chosen?",
					answer: 'Another Offer for this birth is still open, and the new one goes by the answer you gave then.'
				},
				{
					question: 'No place to enter a fee?',
					answer: 'You picked an employee. Only a contractor gets a fee for each birth, and someone new joins as one.'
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
				"Under **Offers** in that Client's care, press **Show to the family**, and the Client can choose that Doula.",
				"You get an email when the family has picked, and it's under **Needs you** on your [Overview](overview#needs-you). Nobody is booked yet, so press the button to book that Doula. The other Offers close."
			],
			notes: [
				{
					question: 'Does the family need more time?',
					answer: 'If the day goes by with nobody booked, press **Set a new day**. It asks each Doula whose Offer was still open when the day came. No button? Then nobody was left, so [send a new Offer](offers#send-an-offer).'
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
					readers: ['contractor'],
					question: 'Does **Terms** say to cover certain days?',
					answer: 'You may be on call for only those days, or for the whole birth. Ask your Practice which it is before you accept. Once you accept, [On call](on-call#births) shows the days you have.'
				},
				{
					question: 'Does it say **First Doula to say yes**?',
					answer: 'Your Practice may have asked other Doulas too. Once one says yes, it closes for the rest.'
				},
				{
					question: "Does it say **I'm available**, not **Accept**?",
					answer:
						"The family is choosing. Your yes means you're free, and the birth is yours only if your Practice books you. Until then it stays here, marked **Available, not booked**, and you can press **No longer available**."
				},
				{
					question: 'Did you change your mind?',
					answer: "After a yes, open the Client's care and press **I can't do this one**. [Here is what happens then](a-clients-care#cant-do-this-one). After a no, ask an Owner or an Admin to send you a new Offer."
				}
			]
		},
		{
			key: 'your-work',
			readers: ['contractor'],
			isOnScreen: false,
			heading: 'Your work',
			words: [
				"Every birth that's yours is here, with your fee. Press one to see the terms, whether you've been paid, and a link to the Client's care.",
				"When your work on it ends, the birth stays here, so you can still check that you were paid. The Client's name and the link go away."
			],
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
				"A birth that's yours moves to **Your work**, with its terms and a link to the Client's care. The ones you can't answer any more go under **Closed**, and each one says why."
		}
	],
	related: [{ to: 'on-call' }, { to: 'a-clients-care' }, { to: 'staff', readers: ['run-a-team'] }, { to: 'schedule', readers: ['on-a-team', 'contractor'] }]
} satisfies HelpSection;
