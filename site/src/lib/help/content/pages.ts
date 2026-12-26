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

// One setting each, at the app's own address for it. The menu lists them while Settings, or one of them, is open.
const A_SETTING = { isHelpOnly: true, under: 'settings', isFolded: true, hasScreen: false } as const;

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
	{ key: 'invoices', name: 'All Invoices', startsWithFirstClient: true },
	{ key: 'contracts', name: 'All Contracts', startsWithFirstClient: true },
	{ key: 'offers', name: 'Offers', startsWithFirstClient: true },
	{ key: 'staff', name: 'Staff' },
	{ key: 'settings', name: 'Settings' },
	{ key: 'settings/name', name: 'Practice name', ...A_SETTING },
	{ key: 'settings/website', name: 'Website', ...A_SETTING },
	{ key: 'settings/request-link', name: 'Request link', ...A_SETTING },
	{ key: 'settings/timezone', name: 'Timezone', ...A_SETTING },
	{ key: 'settings/client-fields', name: 'Practice questions', ...A_SETTING },
	{ key: 'settings/care-plan', name: 'Care Plan', ...A_SETTING },
	{ key: 'settings/birth-plan', name: 'Birth Plan', ...A_SETTING },
	{ key: 'settings/contract-template', name: 'Contract', ...A_SETTING },
	{ key: 'settings/care-length', name: 'Length of care', ...A_SETTING },
	{ key: 'settings/on-call', name: 'On-call rule', ...A_SETTING },
	{ key: 'settings/urgent-calls', name: 'Urgent calls', ...A_SETTING },
	{ key: 'settings/payments', name: 'Stripe and invoices', ...A_SETTING },
	{ key: 'settings/rates', name: 'Rates', ...A_SETTING },
	{ key: 'settings/billing-details', name: 'Billing details', ...A_SETTING },
	{ key: 'settings/mfa', name: 'Two-factor authentication for all Staff', ...A_SETTING },
	{ key: 'settings/blocked-addresses', name: 'Blocked email addresses', ...A_SETTING },
	{ key: 'settings/credits', name: 'Credits', ...A_SETTING },
	{ key: 'settings/activity', name: 'Activity', ...A_SETTING },
	{ key: 'settings/export', name: 'Download your data', ...A_SETTING },
	{ key: 'settings/delete', name: 'Delete this Practice', ...A_SETTING }
] as const satisfies readonly HelpSectionPage[];

// The pages that are the same for everyone, last in every reader's menu.
export const SHARED_PAGES = [
	{ key: 'your-account', name: 'Your account' },
	{ key: 'signing-in', name: 'Signing in', hasScreen: false }
] as const satisfies readonly HelpSharedPage[];

// Every setting an Owner or an Admin has, and the four that anyone can read.
const OWNERS_SETTINGS = [
	'settings/name',
	'settings/website',
	'settings/request-link',
	'settings/timezone',
	'settings/client-fields',
	'settings/care-plan',
	'settings/birth-plan',
	'settings/contract-template',
	'settings/care-length',
	'settings/on-call',
	'settings/urgent-calls',
	'settings/payments',
	'settings/rates',
	'settings/billing-details',
	'settings/mfa',
	'settings/blocked-addresses',
	'settings/credits',
	'settings/activity',
	'settings/export',
	'settings/delete'
] as const;
const READ_ONLY_SETTINGS = ['settings/care-plan', 'settings/birth-plan', 'settings/contract-template', 'settings/activity'] as const;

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
		'settings',
		...OWNERS_SETTINGS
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
		'settings',
		...OWNERS_SETTINGS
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
		'settings',
		...READ_ONLY_SETTINGS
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
		'settings',
		...READ_ONLY_SETTINGS
	]
} as const satisfies Record<(typeof READERS)[number]['key'], readonly (typeof SECTIONS)[number]['key'][]>;

// The note at the foot of a section with `startsWithFirstClient`.
export const FIRST_CLIENT_NOTE = 'It shows up once your Practice has its first Client.';
