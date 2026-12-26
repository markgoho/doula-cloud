import type { HelpSection } from '../../section.js';

export default {
	page: 'schedule',
	purpose: [
		{ readers: ['work-alone'], text: 'See every Visit you have booked, and add or move one.' },
		{ readers: ['run-a-team'], text: "See every Doula's Visits in one place, and add or move one for any of them." },
		{ readers: ['on-a-team'], text: "See your own Visits, or everyone's, and add or move one." },
		{ readers: ['contractor'], text: "See every Visit for the Clients you're on, and add or move one." }
	],
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: 'Schedule for a doula who works alone. Next is Miriam Lindholm, Thursday March 4 at 9:00am. Below it, March 2027 has five Visits, each with a time and a first name.'
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: 'Schedule for someone who runs a team. Two Visit requests, from Tessa Moreau and Imani Brooks. Today has two Visits, Quinn Dunmore at 10:00am with Aditi and Avery Grier at 11:00am with Kimiko. Below them is March 2027, with Visits on most days.'
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: 'Schedule for a doula on a team. Two Visit requests, from Tessa Moreau and Imani Brooks. Next is Imani Brooks, Thursday March 4 at 6:00pm. Below it, You is checked, and March 2027 has three Visits.'
		},
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: 'Schedule for a contractor. Next is Morgan Grier, Saturday March 6 at 7:30am, with Marisol. Below it, March 2027 has four Visits, for Morgan and Reese.'
		}
	],
	parts: [
		{
			key: 'visit-requests',
			heading: 'Visit requests',
			// No Client of the solo doula's or the contractor's is asking in the pictures.
			isOnScreen: false,
			words: [
				{ readers: ['work-alone'], text: 'When a Client signs in and asks for a Visit, you get an email. The days asked for wait here, at the top of the screen.' },
				{
					readers: ['run-a-team'],
					text: "When a Client signs in and asks for a Visit, the days asked for wait here. The Doulas on that Client's care get an email. If there are none, every Owner and Admin does."
				},
				{
					readers: ['on-a-team'],
					text: "When a Client signs in and asks for a Visit, the days asked for wait here. If you're on that Client's care, you get an email. To see everyone's requests, press **You** to turn it off."
				},
				{
					readers: ['contractor'],
					text: 'When one of your Clients signs in and asks for a Visit, you get an email. The days asked for wait here, at the top of the screen.'
				},
				'Press **Add a Visit** on the card, then pick one of those days or another one. The Client gets an email with a link to it, and the card goes away.',
				'If none of the days work, press **Reply** and suggest others. The card stays until you add a Visit from it, unless you check **Close the request**.'
			],
			pictures: [
				{
					name: 'request',
					readers: ['run-a-team', 'on-a-team'],
					alt: 'A request from Tessa Moreau for Thursday March 4, Friday March 5 or Sunday March 7, morning or evening, with a note. Its Doula is Priya Raman. The buttons are Add a Visit and Reply.'
				}
			]
		},
		{
			key: 'today',
			heading: 'Today',
			words: [
				{ readers: ['work-alone'], text: 'These are your Visits for today. On a day with none, you see **Next** instead, with the first one coming up.' },
				{ readers: ['run-a-team'], text: "These are today's Visits, with the time and the Doula who's going. On a day with none, you see **Next** instead, with the first one coming up." },
				{ readers: ['on-a-team'], text: 'These are your Visits for today. On a day with none, you see **Next** instead, with the first one coming up.' },
				{ readers: ['contractor'], text: "These are today's Visits, with the time and the Doula who's going. On a day with none, you see **Next** instead, with the first one coming up." },
				"It's there in **Month** and **Week**, as long as today is in the month or week you're looking at. **List** doesn't have it. On a phone, only **Week** does."
			]
		},
		{
			key: 'calendar',
			heading: 'The calendar',
			words: [
				'The arrows move you along, and **Today** brings you back. **Week** gives each day more room, and **List** has one Visit under another.',
				{ readers: ['run-a-team'], text: 'Each Doula has a color. To see just one person, press **Any Doula** and pick a name. In a small team, each Doula has a box to press instead.' },
				{ readers: ['on-a-team'], text: "The menu opens this screen on your own Visits. To see everyone's, press **You** to turn it off. Each Doula has a color." },
				{ readers: ['contractor'], text: 'Each Doula has a color, so you can tell your Visits from the ones another Doula is making.' },
				{
					readers: ['run-a-team'],
					text: "An orange Visit was given to a Doula who's no longer on that [Client's care](a-clients-care#doulas). To see only those, check **Needs a Doula**. It looks at the month or week you have open."
				},
				{ readers: ['on-a-team', 'contractor'], text: "An orange Visit was given to a Doula who's no longer on that Client's care. An Owner or an Admin can give it to someone else." },
				'With more than ten Visits, you can also look for one with **Find a Visit by Client**.',
				'On a phone you start with the list. **Month** has a dot for each Visit, or a number if there are more than three. Press a day to see who it is.'
			],
			pictures: [
				{
					name: 'phone-work-alone',
					readers: ['work-alone'],
					alt: 'March 2027, narrow as on a phone. Five days have a dot. Thursday, March 4 is pressed, and under the calendar it has Miriam Lindholm, 9:00am, Postpartum, and a plus button.'
				},
				{
					name: 'phone-run-a-team',
					readers: ['run-a-team'],
					alt: 'March 2027, narrow as on a phone. Most days have dots, and four have a number, 4 or 5. Tuesday, March 9 is pressed. Under the calendar are Tessa Moreau with Priya, Morgan Grier with Marisol and Quinn Bishop with Rowan, each with a time.'
				},
				{
					name: 'phone-on-a-team',
					readers: ['on-a-team'],
					alt: 'March 2027, narrow as on a phone. Three days have a dot. Tuesday, March 9 is pressed, and under the calendar it has Tessa Moreau, 10:00am, with Priya, and a plus button.'
				},
				{
					name: 'phone-contractor',
					readers: ['contractor'],
					alt: 'March 2027, narrow as on a phone. Four days have a dot. Tuesday, March 9 is pressed, and under the calendar it has Morgan Grier, 10:00am, with Marisol, and a plus button.'
				}
			],
			notes: [
				{
					readers: ['contractor'],
					question: 'Is a Visit missing?',
					answer: "You see only the Clients you're on. For anyone else, ask an Owner or an Admin."
				}
			]
		},
		{
			key: 'open-a-visit',
			heading: 'Open or move a Visit',
			words: [
				'Press a Visit to see the whole name and what kind it is. If the time has changed, press **Move** and enter the new one.',
				{ readers: ['work-alone'], text: "If the old time and the new one are both still ahead, the Client gets an email. A Client who hasn't set up a sign-in gets none, so let that Client know yourself." },
				{ readers: ['run-a-team', 'on-a-team', 'contractor'], text: "If the old time and the new one are both still ahead, the Client gets an email. A Client who hasn't set up a sign-in gets none, so let that Client know yourself. If the Visit isn't yours, tell the Doula too." },
				{ readers: ['work-alone', 'on-a-team', 'contractor'], text: "**Open record** takes you to the Client's care, where your notes on the Visit go." },
				{ readers: ['run-a-team'], text: "**Open record** takes you to the Client's care, where the notes go. Press **Reassign** there to give the Visit to another Doula." }
			],
			pictures: [
				{ name: 'visit-work-alone', readers: ['work-alone'], alt: 'Miriam Lindholm, Postpartum visit, Thursday March 4, 9:00am. Below are Move and Open record.' },
				{ name: 'visit-run-a-team', readers: ['run-a-team'], alt: 'Tessa Moreau, Prenatal visit, Tuesday March 9, 10:00am, Priya Raman. Below are Move and Open record.' },
				{ name: 'visit-on-a-team', readers: ['on-a-team'], alt: 'Tessa Moreau, Prenatal visit, Tuesday March 9, 10:00am, Priya Raman. Below are Move and Open record.' },
				{ name: 'visit-contractor', readers: ['contractor'], alt: 'Morgan Grier, Prenatal visit, Tuesday March 9, 10:00am, Marisol Terrazas. Below are Move and Open record.' }
			],
			notes: [
				{
					question: 'Is the Visit off?',
					answer: "Press **Open record**, then **Move** next to the Visit, then **Clear the day**. It leaves Schedule, and stays on the Client's care with no day. If it was still to come, the Client gets an email that it changed."
				}
			]
		},
		{
			key: 'add-a-visit',
			heading: 'Add a Visit',
			words: [
				{ readers: ['work-alone'], text: 'You only enter who and when. DoulaCloud works out if it is a prenatal, birth or postpartum Visit.' },
				{ readers: ['run-a-team'], text: "You can add one for any Doula. The Doula gets an email. If that Doula isn't on the Client's care yet, adding the Visit does that too." },
				{ readers: ['on-a-team'], text: "A Visit you add is yours. If you aren't on the Client's care yet, this adds you." },
				{ readers: ['contractor'], text: "A Visit you add is yours, for a Client you're on." }
			],
			steps: [
				'Press **Add a Visit**.',
				'Choose the Client.',
				'Enter the day and the time. You can leave the end time out.',
				{ readers: ['run-a-team'], text: 'Press **Choose a Doula**, unless a name is already there.' },
				'Press **Add a Visit**.'
			],
			pictures: [
				{ name: 'add-work-alone', readers: ['work-alone'], alt: 'Add a Visit for Elena Marchetti, Birth, due March 21. The day is March 10, the time 10:00 AM and the end time 11:30 AM.' },
				{
					name: 'add-run-a-team',
					readers: ['run-a-team'],
					alt: 'Add a Visit for Morgan Grier, Birth, due March 20. The day is March 10, the time 10:00 AM and the end time 11:30 AM. Below is Choose a Doula.'
				},
				{
					name: 'add-on-a-team',
					readers: ['on-a-team'],
					alt: 'Add a Visit for Morgan Grier, Birth, due March 20. The day is March 10, the time 10:00 AM and the end time 11:30 AM. A line says Adds you to this birth.'
				},
				{
					name: 'add-contractor',
					readers: ['contractor'],
					alt: 'Add a Visit for Morgan Grier, Birth, due March 20. The day is March 10, the time 10:00 AM and the end time 11:30 AM.'
				}
			],
			notes: [
				{ question: 'Does the Client get an email?', answer: "Yes, if the Visit is still to come. A Client who hasn't set up a sign-in gets none, so let that Client know yourself." },
				{ readers: ['run-a-team'], question: 'Does a contractor say **no accepted Offer**?', answer: 'That contractor has to accept an Offer for that Client first. See [Offers](offers#send-an-offer).' },
				{ readers: ['on-a-team', 'contractor'], question: 'Is the Visit for another Doula?', answer: 'Ask an Owner or an Admin. Only they can add one for someone else.' }
			]
		}
	],
	related: [{ to: 'a-clients-care' }, { to: 'on-call' }, { to: 'offers', readers: ['run-a-team', 'contractor'] }, { to: 'invoices', readers: ['work-alone', 'on-a-team'] }]
} satisfies HelpSection;
