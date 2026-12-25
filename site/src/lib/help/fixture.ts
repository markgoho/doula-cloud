import type { HelpSource } from './source.js';

/**
 * A made-up Help for specs, small enough to read in one go. Its words are
 * nobody's, so the real ones can change without a spec knowing.
 */
export const madeUpHelp: HelpSource = {
	readers: [
		{ key: 'run-a-team', name: 'I run a team', hint: 'Owner or Admin' },
		{ key: 'contractor', name: "I'm a contractor", hint: 'Contracted doula' }
	],
	sections: [
		{ key: 'getting-started', name: 'Getting started', isHelpOnly: true, hasScreen: false },
		{ key: 'clients', name: 'Clients', startsWithFirstClient: true },
		{ key: 'a-clients-page', name: "A Client's page", isHelpOnly: true, under: 'clients', hasScreen: false },
		{ key: 'staff', name: 'Staff', hasScreen: false }
	],
	sharedPages: [{ key: 'signing-in', name: 'Signing in', hasScreen: false }],
	menus: {
		'run-a-team': ['getting-started', 'clients', 'a-clients-page', 'staff'],
		contractor: ['getting-started', 'clients', 'a-clients-page']
	},
	firstClientNote: 'It comes with your first Client.',
	written: [
		{
			page: 'clients',
			purpose: [
				{ readers: ['run-a-team'], text: 'See everyone in one list.' },
				{ readers: ['contractor'], text: "See the Clients you're on." }
			],
			screens: [
				{ name: 'screen-team', readers: ['run-a-team'], alt: 'The list, with two Clients.' },
				{ name: 'screen-contractor', readers: ['contractor'], alt: 'The list, with one Client.' }
			],
			parts: [
				{ key: 'past', heading: 'Past Clients', group: 'The list', words: 'They stay in the list.', isOnScreen: false },
				{
					key: 'a-card',
					heading: 'A card',
					group: 'The list',
					words: ['Each card is a Client.', 'Ask about it on the [first page](signing-in), or see [who works here](/pricing).'],
					pictures: [{ name: 'card', alt: [{ readers: ['run-a-team'], text: 'Two cards.' }, { readers: ['contractor'], text: 'One card.' }] }]
				},
				{
					key: 'add',
					readers: ['run-a-team'],
					heading: 'Add a Client',
					steps: ['Press **Add a Client**.', 'Type a name.'],
					notes: [
						{ question: 'No **Add a Client** button?', answer: 'Ask an Owner on [Staff](staff#roles).' },
						{ readers: ['contractor'], question: 'Who?', answer: 'Not shown to a team.' }
					]
				}
			],
			related: [{ to: 'staff', readers: ['run-a-team'] }, { to: 'signing-in' }]
		},
		{
			page: 'staff',
			purpose: 'See who works here.',
			parts: [{ key: 'roles', heading: 'Roles', words: 'Each person has one.' }],
			notInMenu: "Staff isn't in your menu. Only an Owner has it, so ask one."
		},
		{
			page: 'signing-in',
			purpose: 'Get back in.',
			parts: [{ key: 'password', heading: 'A lost password', words: 'Press **Forgot password**. Then read [Clients](clients).' }]
		},
		{
			page: 'getting-started',
			purpose: 'Begin here.',
			parts: [{ key: 'first', heading: 'Your first day', words: 'Look around.' }]
		},
		{
			page: 'a-clients-page',
			purpose: 'See one Client.',
			parts: [{ key: 'notes', heading: 'Notes', words: 'Add one.' }]
		}
	],
	pictures: {
		'clients/screen-team': {
			width: 1280,
			height: 800,
			markers: [
				{ key: 'add', x: 40, y: 10 },
				{ key: 'a-card', x: 20, y: 50 }
			]
		},
		'clients/screen-contractor': { width: 1280, height: 800, markers: [{ key: 'a-card', x: 20, y: 40 }] },
		'clients/card': { width: 500, height: 300, markers: [] },
		'staff/card': { width: 500, height: 300, markers: [{ key: 'roles', x: 10, y: 10 }] }
	},
	struckLines: [],
	hasSitePage: (path) => path === '/pricing'
};

/**
 * The same with a page that has pages of its own, one step further down its
 * address.
 */
export const madeUpHelpWithSettings: HelpSource = {
	...madeUpHelp,
	sections: [
		...madeUpHelp.sections,
		{ key: 'settings', name: 'Settings', hasScreen: false },
		{ key: 'settings/rates', name: 'Rates', isHelpOnly: true, under: 'settings', isFolded: true, hasScreen: false }
	],
	menus: { ...madeUpHelp.menus, 'run-a-team': ['clients', 'settings', 'settings/rates'] },
	written: [
		...madeUpHelp.written,
		{
			page: 'settings',
			purpose: 'Change how it works.',
			parts: [{ key: 'getting-paid', heading: 'Getting paid', pages: ['settings/rates'] }],
			notInMenu: "Settings isn't in your menu."
		},
		{
			page: 'settings/rates',
			purpose: 'What you charge.',
			parts: [{ key: 'change', heading: 'Change one', words: 'Press it.' }],
			notInMenu: "Rates isn't in your Settings."
		}
	]
};
