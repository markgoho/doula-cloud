import type { HelpSection } from '../../section.js';

export default {
	page: 'on-call',
	isFinished: true,
	purpose: [
		{ readers: ['work-alone'], text: "See which births you're on call for tonight, and your days on call for the weeks ahead." },
		{ readers: ['run-a-team'], text: 'See who is on call for each birth, tonight and in the weeks ahead, and which days still need someone.' },
		{ readers: ['on-a-team'], text: "See who is on call for each birth, tonight and in the weeks ahead, and when it's you." },
		{ readers: ['contractor'], text: "See when you're on call for the births you're on, and who has the other days." }
	],
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: 'On call for a doula who works alone. Three births tonight, then five births with a bar for the days on call. One has a dashed box, away March 11 to 13.'
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: 'On call for someone who runs a team. Five births tonight, each with a Doula, then a row for every birth with a bar for each Doula. Two rows have a dashed box, Add a Doula.'
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: 'On call for a doula on a team. Five births tonight, with Millie Boyd first, on call You. Then a row for every birth with a bar for each Doula.'
		},
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: 'On call for a contractor. One birth tonight, Morgan Grier, and one row below it with the days two Doulas share.'
		}
	],
	parts: [
		{
			key: 'tonight',
			heading: 'Tonight',
			words: [
				{ readers: ['work-alone'], text: "These are the births you're on call for tonight, with how far along each one is and when it's due." },
				{ readers: ['run-a-team', 'on-a-team'], text: 'Each card is a birth, with the Doula to call if labor starts tonight.' },
				{ readers: ['contractor'], text: 'Each card is one of your births, with the Doula to call if labor starts tonight.' },
				{ readers: ['on-a-team', 'contractor'], text: "When that's you, the card says **You**." },
				{
					readers: ['work-alone'],
					text: "If you're away, that birth's card turns orange. Press **Find a backup** on it to ask another doula to step in."
				},
				{ readers: ['run-a-team'], text: 'If nobody is on call, the card turns orange. Press **Add a Doula** on it to pick someone.' },
				{ readers: ['on-a-team', 'contractor'], text: 'If nobody is on call, the card turns orange.' }
			],
			pictures: [
				{
					name: 'tonight-work-alone',
					readers: ['work-alone'],
					alt: 'Tonight. Three cards: Marguerite Ashworth, 41 weeks, Philomena Okafor-Reyes, 39 weeks, and Tallulah Brightwater, 38 weeks, each with a due date.'
				},
				{
					name: 'tonight-run-a-team',
					readers: ['run-a-team'],
					alt: 'Tonight. Five cards. The first is Casey Estrada, on call Rowan Petrosyan.'
				},
				{
					name: 'tonight-on-a-team',
					readers: ['on-a-team'],
					alt: 'Tonight. Five cards. The first is Millie Boyd, on call You. The next is Casey Estrada, on call Rowan Petrosyan.'
				},
				{
					name: 'tonight-contractor',
					readers: ['contractor'],
					alt: 'Tonight. One card: Morgan Grier, on call Marisol Terrazas.'
				}
			],
			notes: [
				{
					readers: ['on-a-team', 'contractor'],
					question: 'No **Add a Doula** button?',
					answer: 'Only an Owner or an Admin can add someone. If you see an orange card, let one of them know.'
				},
				{
					question: 'Is a birth missing?',
					answer: [
						{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: "It isn't on call yet, or it has no due date. Look for it under [Births](on-call#births)." },
						{ readers: ['contractor'], text: "You see only the births you're on. If it's one of yours, look for it under [Births](on-call#births)." }
					]
				}
			]
		},
		{
			key: 'births',
			heading: 'Births',
			words: [
				{ readers: ['work-alone'], text: "Each row is a birth, and the bar is the days you're on call for it. The pin is the due date." },
				{ readers: ['run-a-team', 'on-a-team'], text: "Each row is a birth, and each bar is one Doula's days on call. The pin is the due date." },
				{ readers: ['contractor'], text: "Each row is one of your births, and each bar is one Doula's days on call. The pin is the due date." },
				{ readers: ['work-alone'], text: 'To change your days, press the pencil on the bar.' },
				{ readers: ['run-a-team'], text: 'To change who has which days, press the pencil on a bar.' },
				{ readers: ['on-a-team', 'contractor'], text: 'A dashed orange box means nobody is on call for those days.' },
				{
					readers: ['run-a-team', 'on-a-team'],
					text: 'Press **Doulas** to turn it around, with a row for each Doula. If someone has two births at once, you can see it there.'
				}
			],
			pictures: [
				{
					name: 'births-work-alone',
					readers: ['work-alone'],
					alt: 'Two births. Marguerite Ashworth, on call to March 8. Philomena Okafor-Reyes, due March 6, on call to March 10, away March 11 to 13, then on call again to March 20.'
				},
				{
					name: 'births-run-a-team',
					readers: ['run-a-team'],
					alt: 'Two births. Casey Estrada, due March 3: Rowan Petrosyan to March 10, then nobody on call March 11 to 17. Quinn Estrada, due March 4: Rowan to March 18. Each bar has a pencil.'
				},
				{
					name: 'births-on-a-team',
					readers: ['on-a-team'],
					alt: 'Two births. Casey Estrada, due March 3: Rowan Petrosyan to March 10, then nobody on call March 11 to 17. Quinn Estrada, due March 4: Rowan to March 18.'
				},
				{
					name: 'births-contractor',
					readers: ['contractor'],
					alt: 'Morgan Grier, due March 20. Marisol Terrazas is on call to March 4 and March 7 to 12. Lena Vasquez is on call March 5 to 6, and from March 13.'
				}
			],
			notes: [
				{
					readers: ['on-a-team', 'contractor'],
					question: "Can't change the days?",
					answer: 'Only an Owner or an Admin can.'
				},
				{
					question: 'A birth with no bar?',
					answer: [
						{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'It needs a due date first. Press **Add due date** next to it.' },
						{ readers: ['contractor'], text: 'It needs a due date first. Ask your Practice to add it.' }
					]
				}
			]
		},
		{
			key: 'choose-the-days',
			heading: 'Choose the days',
			words: [
				'You start with the next 30 days. The arrows move you along, and **Today** brings you back.',
				'The menu next to them has tonight, a week, or **Choose days** for dates of your own.',
				{ readers: ['work-alone'], text: 'If you have time away coming up, press **Needing cover** to see only the births that still need a backup.' },
				{
					readers: ['run-a-team'],
					text: "To see one Doula's births, press **Any Doula** and pick a name. To see only the births that need someone, press **Needing cover**."
				},
				{ readers: ['on-a-team'], text: "To see only the births you're on call for, press **Any Doula** and pick **You**." }
			]
		},
		{
			key: 'find-a-backup',
			readers: ['work-alone'],
			heading: 'Find a backup',
			words: "A dashed orange box is time you're away, with no backup yet. You can send another doula an Offer for those days.",
			steps: [
				'Press the dashed box.',
				"Enter the doula's email address.",
				'Make sure the right births are checked.',
				"Enter what you'll pay for each birth, and the area it's in.",
				'Press **Send Offer**.'
			],
			pictures: [
				{
					name: 'backup',
					alt: 'Find a backup, March 11 to 13. It asks for an email address, the births, a fee for each birth, and the area. The button is Send Offer.'
				}
			],
			notes: [
				{
					question: 'What does the other doula see?',
					answer: "The days, the fee, the area, the due date, and the Client's first initial. The name comes only after a yes."
				}
			]
		},
		{
			key: 'fill-a-gap',
			readers: ['run-a-team'],
			heading: 'Fill a gap',
			words: [
				'A dashed orange box is days with nobody on call. Press it, and you get a list of who is free and who already has another birth.',
				'Press **Add** next to a Doula to put that person on call. A contractor gets an Offer first, and can say yes or no.'
			],
			pictures: [
				{
					name: 'available',
					alt: 'Part of the list. Joss Adeyemi and Priya Raman, 1 other birth each, and Marisol Terrazas, 2 other births, have an Add button. Fern Okada, a contractor, has Send an Offer.'
				}
			]
		},
		{
			key: 'add-time-away',
			heading: 'Add time away',
			words: [
				{ readers: ['work-alone', 'on-a-team', 'contractor'], text: "Add it for any time you can't be reached, even a few hours. You enter it once, and it goes on every birth it touches." },
				{ readers: ['run-a-team'], text: "Add it for any time a Doula can't be reached, even a few hours. You enter it once, and it goes on every birth it touches." }
			],
			steps: [
				'Press **Add time away**.',
				{ readers: ['run-a-team'], text: 'Choose who is away.' },
				{ readers: ['work-alone'], text: "Enter when you're away. You can add a reason, and only you can read it." },
				{ readers: ['on-a-team', 'contractor'], text: "Enter when you're away. You can add a reason, and the Client never sees it." },
				{ readers: ['run-a-team'], text: 'Enter when it starts and ends. You can add a reason, and the Client never sees it.' },
				{ readers: ['run-a-team', 'on-a-team', 'contractor'], text: 'Choose who covers each birth, or **Nobody on call**.' },
				'Check it over, then add it.'
			],
			pictures: [
				{ name: 'when', readers: ['work-alone'], alt: 'When are you away? It asks for From and Until, each with a day and a time, and a reason, which is optional.' },
				{ name: 'cover-run-a-team', readers: ['run-a-team'], alt: 'Who is covering? For Millie Boyd, March 11 to 14, the choices are Bethany Kroll or Nobody on call.' },
				{ name: 'cover-on-a-team', readers: ['on-a-team'], alt: 'Who is covering? For Millie Boyd, March 11 to 14, the choices are Bethany Kroll or Nobody on call.' },
				{ name: 'cover-contractor', readers: ['contractor'], alt: 'Who is covering? For Morgan Grier, March 13 to 14, the choices are Marisol Terrazas or Nobody on call.' }
			],
			notes: [
				{
					readers: ['run-a-team', 'on-a-team', 'contractor'],
					question: 'Is the Doula you want not there?',
					answer: [
						{ readers: ['run-a-team'], text: 'Only a Doula on the same birth can cover it. Choose **Nobody on call**, then [fill the gap](on-call#fill-a-gap).' },
						{
							readers: ['on-a-team', 'contractor'],
							text: 'Only a Doula on the same birth can cover it. Choose **Nobody on call**, and every Owner and Admin gets an email.'
						}
					]
				}
			]
		},
		{
			key: 'on-call-rule',
			readers: ['work-alone', 'run-a-team'],
			heading: 'On-call rule',
			words: [
				"This decides when on call starts and how long it goes on, for every birth. At first, that's from week 37 of pregnancy until 14 days after the due date.",
				{
					readers: ['work-alone'],
					text: "It also sets the hour one day on call ends and the next begins. That's 8 AM until you change it, so a 2 AM call still counts as the night before."
				},
				{
					readers: ['run-a-team'],
					text: "It also sets the hour one day on call ends and the next begins. That's 8 AM until you change it, so a 2 AM call still goes to last night's Doula."
				},
				"When you save a change, the days move for every birth, except one with its own start. You'll find the rule in [Settings](settings) too."
			],
			pictures: [
				{
					name: 'rule',
					alt: 'On call starts at a week of pregnancy, 37 weeks. Days on call after the due date, 14. On call changes over at 8:00 AM.'
				}
			]
		}
	],
	next: [{ to: 'schedule' }, { to: 'clients' }, { to: 'offers', readers: ['run-a-team', 'contractor'] }, { to: 'settings', readers: ['work-alone'] }]
} satisfies HelpSection;
