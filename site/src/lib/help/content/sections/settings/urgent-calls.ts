import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/urgent-calls',
	purpose: "A number for Clients to call when a message can't wait.",
	parts: [
		{
			key: 'number',
			heading: 'The number to call',
			words: [
				'Enter the phone number, then say when to call it, such as when labor starts.',
				'If you leave both empty, Clients see no number.'
			]
		},
		{
			key: 'where',
			heading: 'Where Clients see it',
			words: 'It is on the first page of the portal, and beside their Messages.'
		}
	],
	related: [{ to: 'on-call' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
