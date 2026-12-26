import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/credits',
	purpose: 'A Credit pays for DoulaCloud. See how many you have, and buy more.',
	parts: [
		{
			key: 'use',
			heading: 'What uses a Credit',
			words: 'You use one for each birth, or for postpartum care on its own, when [you add care](a-clients-page#add-care). More care for the same birth, up to a year after it, doesn\'t use another.',
			notes: [
				{
					question: 'Out of Credits?',
					answer: "Work you've started goes on as before. You need a Credit to start the next one."
				}
			]
		},
		{
			key: 'buy',
			heading: 'Buy more',
			words: 'Press **Buy Credits**. You pay on a Stripe page, and Credits never expire. The [pricing page](/pricing) has the price.'
		},
		{
			key: 'history',
			heading: 'History',
			words: 'This is each Credit you bought or used, and which Client it was for.',
			pictures: [
				{ name: 'credits', alt: 'History. Five lines say Care added, each with a Client and one Credit used. Below are a Purchase of 5 and 3 Welcome credits.' }
			]
		}
	],
	related: [{ to: 'a-clients-page' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
