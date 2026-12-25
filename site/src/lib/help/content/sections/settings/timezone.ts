import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/timezone',
	purpose: 'This decides which day a Visit falls on.',
	parts: [
		{
			key: 'move',
			heading: 'If you move',
			words: "Change it here. It counts for Visits you've already had, too. One close to midnight can land on another day."
		}
	],
	related: [{ to: 'schedule' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
