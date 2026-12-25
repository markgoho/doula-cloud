import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/delete',
	purpose: 'Close your Practice for good, after 30 days.',
	parts: [
		{
			key: 'before',
			heading: 'Before you can start',
			words: [
				'Every Invoice has to be paid or voided, and you need [two-factor authentication](your-account#two-factor).',
				'You also have to [download your data](settings/export). If anything in your Practice changes after that, download it again.',
				{ readers: ['run-a-team'], text: 'Only an Owner can delete the Practice or bring it back.' }
			]
		},
		{
			key: 'thirty-days',
			heading: 'During the 30 days',
			words: [
				{ readers: ['work-alone'], text: "You can't use the Practice, and Clients can't use the portal. If you change your mind, press **Restore this Practice**." },
				{ readers: ['run-a-team'], text: "Nobody on your team can use the Practice, and Clients can't use the portal. If you change your mind, an Owner can press **Restore this Practice**." }
			],
			notes: [
				{
					question: 'Lost your download?',
					answer: "You can't get another once the 30 days have started, unless the Practice is restored first."
				},
				{
					question: 'Will you be reminded?',
					answer: [
						{ readers: ['work-alone'], text: 'Yes. You get an email 7 days before the end.' },
						{ readers: ['run-a-team'], text: 'Yes. Every Owner gets an email 7 days before the end.' }
					]
				}
			]
		},
		{
			key: 'after',
			heading: 'After that',
			words: [
				"It can't be undone. Your Clients' personal details are erased, and any Credits you have left are gone.",
				'DoulaCloud keeps the rest as it was written, even where it names a Client. That means Visits and their notes, plans, Messages and files, Contracts, Invoices and payments. Nobody at your Practice can open any of it.'
			]
		}
	],
	related: [{ to: 'settings/export' }],
	notInMenu: "This isn't in your Settings. Only an Owner has it, so ask one."
} satisfies HelpSection;
