import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/request-link',
	purpose: 'A page where someone new can ask you to get in touch.',
	parts: [
		{
			key: 'turn-on',
			heading: 'Turn it on',
			words: [
				'Press the switch at the top. You get a link for your website or your Instagram bio.',
				'Press the switch again to turn it off, and the page comes down.'
			],
			notes: [
				{
					question: "Don't see the link yet?",
					answer: 'A new page takes a few minutes. Press **Check again** to see if it is up.'
				}
			]
		},
		{
			key: 'requests',
			heading: 'When a request comes in',
			words: [
				{ readers: ['work-alone'], text: 'It shows up on your [Overview](overview#needs-you), and you get an email.' },
				{ readers: ['run-a-team'], text: 'It shows up on [Overview](overview#needs-you) for each Owner and Admin, who get an email too.' }
			],
			notes: [
				{
					question: 'More requests than emails?',
					answer: "You get one email an hour at most, so look at [Overview](overview#needs-you) for the rest. A request is deleted after 90 days unless you add that person as a Client, even if you've replied."
				}
			]
		}
	],
	related: [{ to: 'clients' }, { to: 'settings/website' }],
	notInMenu: "This isn't in your Settings. An Owner or an Admin looks after it, so ask one of them."
} satisfies HelpSection;
