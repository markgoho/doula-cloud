import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/export',
	purpose: 'Get a copy of everything in your Practice.',
	parts: [
		{
			key: 'download',
			heading: 'Download it',
			words: [
				'You need two-factor authentication first. You can set it up in [Your account](your-account#two-factor).',
				'Then press **Download**. It comes as one ZIP file, with spreadsheets, PDFs and pictures inside.',
				"The file has your Clients' private details in it, so keep it somewhere safe.",
				{ readers: ['run-a-team'], text: 'Only an Owner can download it.' }
			]
		}
	],
	related: [{ to: 'settings/delete' }],
	notInMenu: "This isn't in your Settings. Only an Owner has it, so ask one."
} satisfies HelpSection;
