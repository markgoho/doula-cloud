import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/name',
	purpose: 'The name Clients see on the portal, on your page and on new Contracts.',
	parts: [
		{
			key: 'change',
			heading: 'Change the name',
			words: "Type the new one and press **Save**. A Contract you haven't sent yet gets it too."
		},
		{
			key: 'old-name',
			heading: 'What keeps the old name',
			words: "A Contract you've sent keeps the old one. So does the web address of your page. To change the name on card statements, go to Stripe."
		}
	],
	related: [{ to: 'settings/website' }, { to: 'settings/contract-template' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
