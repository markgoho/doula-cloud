import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/on-call',
	purpose: 'When on call starts and how long it goes on, for every birth.',
	parts: [
		{
			key: 'days',
			heading: 'The days',
			words: [
				"At first, on call starts at week 37 of pregnancy. It ends when you record the birth, or 14 days after the due date if you haven't. You can change both numbers.",
				'It can also start on the day a Doula takes the birth, however early that is.',
				{ readers: ['work-alone'], text: "You can also set the hour when on call passes from one day to the next. That's 8 AM until you change it, so a 2 AM call still counts as the night before." },
				{ readers: ['run-a-team'], text: "You can also set the hour when on call passes from one day to the next. That's 8 AM until you change it, so a 2 AM call still goes to last night's Doula." }
			],
			pictures: [
				{ name: 'rule', alt: 'When on call starts: At a week of pregnancy is chosen, 37 weeks, over From the day a Doula takes the birth. Days on call after the due date, 14. On call changes over at 8:00 AM.' }
			]
		},
		{
			key: 'change',
			heading: 'When you change it',
			words: [
				'The days move for every birth. If you [gave a birth its own start](a-clients-care#time-away), it keeps that start and only the rest moves.',
				{ readers: ['run-a-team'], text: 'Days you chose for each Doula stay as they are, so check them.' }
			]
		}
	],
	related: [{ to: 'on-call' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
