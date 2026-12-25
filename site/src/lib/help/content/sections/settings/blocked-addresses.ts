import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/blocked-addresses',
	purpose: 'The addresses DoulaCloud has stopped sending email to, and why.',
	parts: [
		{
			key: 'why',
			heading: 'Why an address is here',
			words: 'An email to it came back, or someone marked one as spam. So DoulaCloud stopped sending there.'
		},
		{
			key: 'unblock',
			heading: 'Unblock one',
			words: 'Check the address with the person. When it works again, press **Unblock**.',
			pictures: [
				{ name: 'blocked', alt: "Why it stopped: The email couldn't be delivered. Blocked since March 2, 2027. The button is Unblock." }
			],
			notes: [
				{
					question: 'No **Unblock** button?',
					answer: "That person marked an email as spam, so the block can't be lifted. Ask for another address."
				}
			]
		}
	],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
