import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/care-length',
	purpose: 'How many weeks after a birth your care usually goes on, and where to see it for each Client.',
	parts: [
		{
			key: 'weeks',
			heading: 'The weeks',
			words: [
				"It's 6 weeks after the birth for birth care, and 12 for postpartum care, until you change them. Each can be anything from 1 to 52.",
				'You can [add postpartum care](contracts#add-care-to-a-contract) to a birth. Once the Client has signed for it, that birth goes by the longer of the two.',
				{ text: "A Client's page says **Care until**, with the weeks. Once the birth is recorded, it says the day.", builtLabels: { 'Care until': 'the words Care until, then a number of weeks after the birth or a day' } }
			],
			pictures: [{ name: 'weeks', alt: 'Length of care. Birth care, after the birth, 6 weeks. Postpartum care, after the birth, 12 weeks. The button is Save.' }],
			notes: [
				{
					question: 'Does care end by itself?',
					answer: 'No. When the day passes, Messages, Visits and Invoices carry on. Care is over when someone presses [End care](a-clients-care#end-care).'
				}
			]
		},
		{
			key: 'change',
			heading: 'When you change it',
			words: [
				'It changes for every Client whose care is still going. If you gave one Client a different length, that stays as it is.',
				{ text: "To give one Client a different length, open the Client's page and look under **Care**. Press the pencil next to **Care until**.", builtLabels: { 'Care until': 'the words Care until, then a number of weeks after the birth or a day' } }
			]
		}
	],
	related: [{ to: 'a-clients-care' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
