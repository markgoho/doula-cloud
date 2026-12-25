import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/client-fields',
	purpose: 'The things you want to know about every Client, such as where the birth is planned.',
	parts: [
		{
			key: 'add',
			heading: 'Add a question',
			words: [
				{ readers: ['work-alone'], text: 'You fill in the answers yourself, and Clients never see them.' },
				{ readers: ['run-a-team'], text: 'Your team fills in the answers, and Clients never see them.' }
			],
			steps: [
				'Press **Add a question**.',
				'Type the question, and choose the kind of answer.',
				'If the answer is picked from a list, type the choices under **Answers to choose from**, one on each line.',
				'Press **Save question**.'
			],
			pictures: [
				{ name: 'add-a-question', alt: 'Add a question. The question is How did you find this Practice? The kind of answer is Choose one, with a box for the answers to choose from. The button is Save question.' }
			]
		},
		{
			key: 'change',
			heading: 'Change a question',
			words: [
				'Press it. You can change the words and its **Place in the list**, but not the kind of answer. If you need another kind, add a new question.'
			],
			pictures: [
				{ name: 'questions', readers: ['run-a-team'], alt: 'Practice questions, with an Add a question button. Under Birth setting: Planned birth setting, Care provider, and Who will be at the birth.' }
			],
			notes: [
				{
					question: 'Done with a question?',
					answer: {
						text: 'Press it, then press **Archive question**. The answers you have are kept. To ask it again, press **Collect again**.',
						builtLabels: { 'Archive question': 'the word Archive, then the word question, in the drawer that edits one' }
					}
				}
			]
		}
	],
	related: [{ to: 'a-clients-page' }, { to: 'settings/care-plan' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
