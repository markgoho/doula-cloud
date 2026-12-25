import type { HelpSection } from '../../section.js';

export default {
	page: 'settings',
	purpose: [
		{ readers: ['work-alone'], text: 'Set up how your Practice looks to Clients, what you ask them, and how you get paid.' },
		{ readers: ['run-a-team'], text: 'Set up how your Practice looks to Clients, what your team asks them, and how you get paid.' },
		{ readers: ['on-a-team', 'contractor'], text: 'Read the questions and the Contract your Practice uses, and look back at what has been done.' }
	],
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: 'Settings for a doula who works alone. The settings are in a list, in groups: Practice, Care, Getting paid, Insurance, Security and DoulaCloud account. Practice name is open beside it.'
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: 'Settings for an Owner with a team. The settings are in a list, in groups: Practice, Care, Getting paid, Insurance, Security and DoulaCloud account. Practice name is open beside it.'
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: 'Settings for a doula on a team. The list has Care Plan, Birth Plan, Contract and Activity. The Care Plan is open beside it, with nothing to change.'
		},
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: 'Settings for a contractor. The list has Care Plan, Birth Plan, Contract and Activity. The Care Plan is open beside it, with nothing to change.'
		}
	],
	parts: [
		{
			key: 'change-a-setting',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Change a setting',
			words: [
				'Press a setting to open it. Under most names, you can see what it is set to now.',
				'Most changes wait until you press **Save**. If you leave before that, the app asks first.',
				'Each setting opens on its own page. Press **All Settings** at the top to go back.'
			],
			notes: [
				{
					readers: ['run-a-team'],
					question: 'Is a setting missing?',
					answer:
						"Only an Owner sees **Two-factor authentication**, **Download your data** and **Delete this Practice**. An Admin's list doesn't have them."
				}
			]
		},
		{
			key: 'practice',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Practice',
			pages: ['settings/name', 'settings/website', 'settings/request-link', 'settings/timezone']
		},
		{
			key: 'care',
			heading: 'Care',
			pages: ['settings/client-fields', 'settings/care-plan', 'settings/birth-plan', 'settings/contract-template', 'settings/on-call', 'settings/urgent-calls'],
			notes: [
				{
					readers: ['on-a-team', 'contractor'],
					question: 'Where are the other settings?',
					answer: 'An Owner or an Admin looks after those, so your list is short. For your own name and password, go to [Your account](your-account).'
				}
			]
		},
		{
			key: 'getting-paid',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Getting paid',
			pages: ['settings/payments', 'settings/rates']
		},
		{
			key: 'insurance',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Insurance',
			pages: ['settings/billing-details']
		},
		{
			key: 'security',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Security',
			pages: ['settings/mfa', 'settings/blocked-addresses']
		},
		{
			key: 'doulacloud-account',
			heading: 'DoulaCloud account',
			pages: ['settings/credits', 'settings/activity', 'settings/export', 'settings/delete']
		}
	],
	related: [
		{ to: 'your-account' },
		{ to: 'contracts' },
		{ to: 'staff', readers: ['run-a-team'] },
		{ to: 'invoices', readers: ['work-alone'] },
		{ to: 'a-clients-page', readers: ['on-a-team', 'contractor'] }
	]
} satisfies HelpSection;
