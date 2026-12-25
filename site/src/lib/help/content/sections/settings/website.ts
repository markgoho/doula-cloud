import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/website',
	purpose: 'Where Clients and Stripe can find you online.',
	parts: [
		{
			key: 'why',
			heading: 'Why you need one',
			words: [
				"Stripe won't let you take card payments until it can see you online. A website of your own is fine, and so is a social profile.",
				"If you don't have one, DoulaCloud can make you a page."
			]
		},
		{
			key: 'your-own',
			heading: 'Use your own',
			words: 'Choose **I have my own website or social profile**, enter its web address and press **Save**.'
		},
		{
			key: 'publish-a-page',
			heading: 'Publish a page',
			steps: [
				'Choose **Publish a page for me**, then press **Continue**.',
				'Say what you offer, and what happens if a Client cancels. Press **Continue**.',
				'Read the page over, then press **Publish page**.'
			],
			pictures: [
				{ name: 'website', alt: 'How will Clients and Stripe find you online? Publish a page for me is chosen. The button is Continue.' }
			],
			notes: [
				{
					question: 'What will be on the page?',
					answer: [
						{ readers: ['work-alone'], text: 'Your Practice name, your own name and email address, what you wrote, and a privacy statement. Anyone can read it. It can take a few minutes to show up.' },
						{ readers: ['run-a-team'], text: "Your Practice name, an Owner's name and email address, what you wrote, and a privacy statement. Anyone can read it. It can take a few minutes to show up." }
					]
				}
			]
		}
	],
	related: [{ to: 'settings/payments' }, { to: 'settings/request-link' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
