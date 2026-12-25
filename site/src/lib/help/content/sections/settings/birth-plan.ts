import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/birth-plan',
	purpose: [
		{ readers: ['work-alone', 'run-a-team'], text: 'The questions on every new Birth Plan.' },
		{ readers: ['on-a-team', 'contractor'], text: 'The questions your Practice asks on every new Birth Plan.' }
	],
	parts: [
		{
			key: 'questions',
			heading: 'The questions',
			words: [
				'A Birth Plan is what a Client wants for the birth. The Client can read it in the portal, and print it.',
				{ readers: ['work-alone', 'run-a-team'], text: 'Press **Add a question** to add one, or press a question to change it.' },
				{ readers: ['on-a-team', 'contractor'], text: "To fill one in, go to [the Client's care](a-clients-care#birth-plan)." }
			],
			notes: [
				{
					readers: ['work-alone', 'run-a-team'],
					question: 'Already filled one in?',
					answer: 'It keeps the questions it has. A change here is for the next one you start.'
				},
				{
					readers: ['work-alone', 'run-a-team'],
					question: 'Done with a question?',
					answer: {
						text: "Press it, then press **Remove question**. New Birth Plans won't ask it.",
						builtLabels: { 'Remove question': 'the word Remove, then the word question, in the drawer that edits one' }
					}
				},
				{
					readers: ['on-a-team', 'contractor'],
					question: 'Want to change a question?',
					answer: 'Only an Owner or an Admin can. Tell one of them what you would like to ask.'
				}
			]
		}
	],
	related: [{ to: 'a-clients-care' }, { to: 'settings/care-plan' }]
} satisfies HelpSection;
