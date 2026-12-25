import type { HelpSection } from '../../section.js';

export default {
	page: 'on-call',
	isFinished: false,
	purpose: [
		{ readers: ['work-alone'], text: "See the births you're on call for tonight, and your days in the weeks ahead." },
		{ readers: ['run-a-team'], text: 'See who is on call for every birth, tonight and in the weeks ahead. Nights with nobody on call stand out.' },
		{ readers: ['on-a-team'], text: 'See who is on call for every birth, tonight and in the weeks ahead.' },
		{ readers: ['contractor'], text: "See who is on call for the births you're on." }
	],
	parts: [
		{
			key: 'tonight',
			heading: 'Tonight',
			words: [
				{ readers: ['work-alone'], text: "Each card is a birth you're on call for tonight." },
				{ readers: ['run-a-team', 'on-a-team'], text: 'Each card is a birth, and the Doula to call if labor starts tonight.' },
				{ readers: ['contractor'], text: 'Each card is one of your births, and the Doula to call if labor starts tonight.' },
				{ readers: ['work-alone'], text: "An orange card means you're away. Press **Find a backup** to send another doula an Offer." },
				{ readers: ['run-a-team'], text: 'An orange card means nobody is on call. Press **Add a Doula** to pick someone.' },
				{ readers: ['on-a-team', 'contractor'], text: 'An orange card means nobody is on call.' }
			],
			notes: [
				{
					readers: ['on-a-team', 'contractor'],
					question: 'No **Add a Doula** button?',
					answer: 'Only an Owner or an Admin can fill a gap. Ask one of them.'
				},
				{ readers: ['contractor'], question: 'Is a birth missing?', answer: "You see only the births you're on." }
			]
		},
		{
			key: 'the-weeks-ahead',
			heading: 'The weeks ahead',
			words: [
				{ readers: ['work-alone'], text: 'Each row is a birth, and each bar is your days on call. The pin is the due date.' },
				{ readers: ['run-a-team', 'on-a-team'], text: 'Each row is a birth. The bars show who is on call and until when. The pin is the due date.' },
				{ readers: ['contractor'], text: 'When you share a birth, the bars show whose days are whose. The pin is the due date.' },
				{ readers: ['work-alone'], text: "A dashed box is time you're away. Press it to find a backup." },
				{ readers: ['run-a-team'], text: 'A dashed box is a gap. Press it to add a Doula. Press the pencil on a bar to change its days.' },
				{ readers: ['on-a-team'], text: 'To see only your births, press **Any Doula** and choose **You**.' }
			],
			notes: [
				{
					readers: ['on-a-team', 'contractor'],
					question: "Can't change the days?",
					answer: 'Only an Owner or an Admin can.'
				}
			]
		},
		{
			key: 'add-time-away',
			heading: 'Add time away',
			words: [
				{ readers: ['work-alone'], text: "Press **Add time away** when you can't be reached, and say when." },
				{ readers: ['run-a-team'], text: "Press **Add time away** when a Doula can't be reached. Choose the Doula, say when, then choose who covers." },
				{ readers: ['on-a-team', 'contractor'], text: "Press **Add time away** when you can't be reached. Say when, then choose who covers." },
				{ readers: ['run-a-team', 'on-a-team', 'contractor'], text: 'Only a Doula on the same birth can cover it.' }
			],
			notes: [
				{
					readers: ['on-a-team', 'contractor'],
					question: 'No **On-call rule** button?',
					answer: 'Only an Owner or an Admin can change it.'
				}
			]
		},
		{
			key: 'on-call-rule',
			readers: ['work-alone', 'run-a-team'],
			heading: 'On-call rule',
			words: 'Choose when on call starts and how long it lasts. One rule covers every birth at your Practice.'
		}
	],
	next: [{ to: 'schedule' }, { to: 'clients' }, { to: 'settings', readers: ['work-alone', 'run-a-team'] }]
} satisfies HelpSection;
