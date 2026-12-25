import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/contract-template',
	purpose: 'The terms every new Contract starts from.',
	parts: [
		{
			key: 'first-time',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Write it the first time',
			words: 'You only do this once.',
			steps: [
				'Pick the care you offer, and press **Continue**.',
				'Check what you want it to cover, and press **Continue** again.',
				'Enter your numbers, and press **Make my Contract**.',
				'Read it over, then press **Save**.'
			],
			pictures: [
				{ name: 'contract-start', alt: 'What should your Contract cover? The list starts with What’s included, Paying, Shifts, Changing a shift and Hours not used, each with an example of its words. All five are checked.' }
			]
		},
		{
			key: 'change',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Change the words',
			words: [
				'Press a part to change it. To move one, drag it by its dots. The opening stays first. Press **Save** when it reads the way you want.',
				"The shaded words are different for each Client. The names and the price fill themselves in, and you're asked for the rest when you make a Contract.",
				'To see what a Client will see, press **Read as a Client**.'
			],
			pictures: [
				{ name: 'contract-edit', alt: 'Contract, with Write and Read as a Client at the top. Below are Opening, What’s included, Dates of care, Price and Signing, then Add a section.' }
			]
		},
		{
			key: 'read',
			readers: ['on-a-team', 'contractor'],
			heading: 'Read the terms',
			words: [
				'The shaded words, such as **Client name**, are filled in for each Client.',
				'Only an Owner or an Admin can change the terms.'
			],
			pictures: [
				{ name: 'contract-terms-on-a-team', readers: ['on-a-team'], alt: 'Contract, set by Lantern Street Doulas. The words Practice name, Client name, Scope of service and the dates are shaded.' },
				{ name: 'contract-terms-contractor', readers: ['contractor'], alt: 'Contract, set by Lantern Street Doulas. The words Practice name, Client name, Scope of service and the dates are shaded.' }
			]
		},
		{
			key: 'older-contracts',
			heading: 'Contracts you already have',
			words: "A change here is only for Contracts written after it. The ones already written keep the words they have, even if they haven't been sent."
		}
	],
	related: [{ to: 'contracts' }, { to: 'settings/rates', readers: ['work-alone', 'run-a-team'] }]
} satisfies HelpSection;
