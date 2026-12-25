import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/rates',
	purpose: 'What you charge for a birth, and for postpartum care on its own.',
	parts: [
		{
			key: 'set',
			heading: 'Set your rates',
			words: [
				'The price on each new [Contract](contracts#send-a-contract) comes from here.',
				'Postpartum care can be one price or by the hour. If some hours come with a birth, say how many.',
				{ readers: ['run-a-team'], text: "Contractors can't see your rates." }
			],
			pictures: [
				{ name: 'rates', alt: 'Rates. Birth rate, then the postpartum hours included with a birth, then postpartum care on its own: One price or By the hour. The button is Save.' }
			]
		},
		{
			key: 'older-contracts',
			heading: 'Contracts you have now',
			words: "A signed one keeps its price. One that isn't signed yet moves to the new rate, unless you typed its price yourself."
		}
	],
	related: [{ to: 'contracts' }, { to: 'settings/payments' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
