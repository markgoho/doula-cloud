import type { HelpSection } from '../../../section.js';

export default {
	page: 'settings/mfa',
	purpose: [
		{ readers: ['work-alone'], text: 'Ask for a code from a phone, on top of the password, from anyone who signs in to your Practice.' },
		{ readers: ['run-a-team'], text: 'Ask everyone at your Practice for a code from a phone, on top of the password.' }
	],
	parts: [
		{
			key: 'turn-on',
			heading: 'Turn it on',
			words: [
				'With this on, a password is not enough to sign in. You need a code from an app on your phone too.',
				{ readers: ['work-alone'], text: 'First, set it up for yourself in [Your account](your-account#two-factor). That may be all you need.' },
				{ readers: ['work-alone'], text: 'If you [add someone](staff#invite) to your Practice later, press **Require it for all Staff** here. Then everyone has to use it.' },
				{ readers: ['run-a-team'], text: 'First, set it up for yourself in [Your account](your-account#two-factor). Then press **Require it for all Staff** here.' },
				{ readers: ['run-a-team'], text: "Anyone who doesn't have it yet has to set it up before opening your Practice again." },
				{ readers: ['run-a-team'], text: 'Only an Owner can turn this on or off.' }
			],
			pictures: [
				{ name: 'two-factor-work-alone', readers: ['work-alone'], alt: 'Two-factor authentication for all Staff. The status is Off. The button is Require it for all Staff.' },
				{ name: 'two-factor-run-a-team', readers: ['run-a-team'], alt: 'Two-factor authentication for all Staff. The status is Off, and 15 Staff are without it. A notice says you need it yourself first, with a link to set it up.' }
			]
		}
	],
	related: [{ to: 'your-account' }, { to: 'signing-in' }],
	notInMenu: "This isn't in your Settings. Only an Owner has it, so ask one."
} satisfies HelpSection;
