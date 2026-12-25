import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/activity',
	purpose: [
		{ readers: ['work-alone', 'run-a-team'], text: 'What was done in your Practice, who did it and when.' },
		{ readers: ['on-a-team'], text: "What was done for your Practice's Clients, who did it and when." },
		{ readers: ['contractor'], text: "What was done for the Clients you're with, who did it and when." }
	],
	parts: [
		{
			key: 'find',
			heading: 'Find something',
			words: [
				'The newest is first. Press an underlined title to open what it is about.',
				'The tabs at the top show one kind at a time, such as **Care** or **Money**.',
				{ readers: ['run-a-team'], text: 'To see what one person did, press **Anyone** and pick a name.' }
			],
			pictures: [
				{ name: 'activity-work-alone', readers: ['work-alone'], alt: 'Activity, with tabs for All, Care, Money and Practice. Under Today, the first line is Time away added, for Philomena Okafor-Reyes.' },
				{ name: 'activity-run-a-team', readers: ['run-a-team'], alt: 'Activity, with tabs for All, Care, Money, Doulas and Practice, and a menu that says Anyone. Under Today, the first line is Client added, Zuri Rutherford.' },
				{ name: 'activity-on-a-team', readers: ['on-a-team'], alt: 'Activity, with tabs for All, Care, Money and Doulas. Under Today, the first line is Client added, Zuri Rutherford, by Renata Alvarez.' },
				{ name: 'activity-contractor', readers: ['contractor'], alt: 'Activity, with tabs for All, Care, Money and Doulas. Under Saturday is Visit added, Morgan Grier, February 27 at 9:30 AM, by Renata Alvarez.' }
			],
			notes: [
				{
					readers: ['on-a-team'],
					question: 'Looking for a change to a setting?',
					answer: 'Changes to settings and to your team show up only for an Owner or an Admin.'
				},
				{
					readers: ['contractor'],
					question: 'Is something missing?',
					answer: "You don't see prices, Invoices or changes to settings. An Owner or an Admin does."
				}
			]
		}
	]
} satisfies HelpSection;
