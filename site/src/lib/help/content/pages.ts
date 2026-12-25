import type { HelpReader, HelpSectionPage, HelpSharedPage } from '../section.js';

/**
 * Help's page list. Each `key` is also the page's address, so a key is on one
 * of the three lists only. Pure data, read by the site, the app's specs, the
 * picture command and the daily run.
 */

// The four readers, in the order they are offered.
export const READERS = [
	{ key: 'work-alone', name: 'I work alone', hint: 'The only doula' },
	{ key: 'run-a-team', name: 'I run a team', hint: 'Owner or Admin' },
	{ key: 'on-a-team', name: "I'm on a team", hint: 'Employed doula' },
	{ key: 'contractor', name: "I'm a contractor", hint: 'Contracted doula' }
] as const satisfies readonly HelpReader[];

/**
 * The pages with a version for each reader. A name is the app's own word for
 * the section, except where `isHelpOnly` says the app's menu doesn't have it.
 */
export const SECTIONS = [
	{ key: 'getting-started', name: 'Getting started', isHelpOnly: true, hasScreen: false },
	{ key: 'overview', name: 'Overview' },
	{ key: 'clients', name: 'Clients', startsWithFirstClient: true },
	{ key: 'a-clients-page', name: "A Client's page", isHelpOnly: true, under: 'clients' },
	{ key: 'a-clients-care', name: "A Client's care", isHelpOnly: true, under: 'clients' },
	{ key: 'on-call', name: 'On call', startsWithFirstClient: true },
	{ key: 'schedule', name: 'Schedule', startsWithFirstClient: true },
	{ key: 'invoices', name: 'Invoices', startsWithFirstClient: true },
	{ key: 'contracts', name: 'Contracts', startsWithFirstClient: true },
	{ key: 'offers', name: 'Offers', startsWithFirstClient: true },
	{ key: 'staff', name: 'Staff' },
	{ key: 'settings', name: 'Settings' }
] as const satisfies readonly HelpSectionPage[];

// The pages that are the same for everyone, last in every reader's menu.
export const SHARED_PAGES = [
	{ key: 'your-account', name: 'Your account' },
	{ key: 'signing-in', name: 'Signing in', hasScreen: false }
] as const satisfies readonly HelpSharedPage[];

/**
 * Each reader's menu, in the order of the app's own. A section that isn't on
 * a reader's menu gets a short page there, from its `notInMenu`.
 */
export const MENUS = {
	'work-alone': [
		'getting-started',
		'overview',
		'clients',
		'a-clients-page',
		'a-clients-care',
		'on-call',
		'schedule',
		'invoices',
		'contracts',
		'staff',
		'settings'
	],
	'run-a-team': [
		'getting-started',
		'overview',
		'clients',
		'a-clients-page',
		'a-clients-care',
		'on-call',
		'schedule',
		'invoices',
		'contracts',
		'offers',
		'staff',
		'settings'
	],
	'on-a-team': [
		'getting-started',
		'overview',
		'clients',
		'a-clients-page',
		'a-clients-care',
		'on-call',
		'schedule',
		'invoices',
		'contracts',
		'offers',
		'settings'
	],
	contractor: [
		'getting-started',
		'overview',
		'clients',
		'a-clients-page',
		'a-clients-care',
		'on-call',
		'schedule',
		'contracts',
		'offers',
		'settings'
	]
} as const satisfies Record<(typeof READERS)[number]['key'], readonly (typeof SECTIONS)[number]['key'][]>;

// The note at the foot of a section with `startsWithFirstClient`.
export const FIRST_CLIENT_NOTE = 'It shows up once your Practice has its first Client.';
