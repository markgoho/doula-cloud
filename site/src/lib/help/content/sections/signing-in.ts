import type { HelpSection } from '../../section.js';

export default {
	page: 'signing-in',
	isFinished: true,
	purpose: "How to get into DoulaCloud, and how to get back in if you've lost your password or your phone.",
	parts: [
		{
			key: 'sign-in',
			heading: 'Sign in',
			words: [
				'Go to app.doula.cloud/login, and enter your email address and password.',
				'If you have [two-factor authentication](your-account#two-factor) on, DoulaCloud then asks for a code. Open the authenticator app on your phone, and enter the 6 digits it shows.'
			],
			pictures: [
				{ name: 'sign-in', alt: 'Sign in. Email address, Password and a Sign in button. Below them are Forgot your password?, Use a recovery code and Client sign in.' },
				{ name: 'code', alt: 'Sign in, after the password. It asks for the Authenticator app code. Below the Continue button is Use a recovery code.' }
			],
			notes: [
				{ question: 'Were you signed out?', answer: "DoulaCloud signs you out after some hours away, 12 at most. That's to keep what you can see there private. Sign in again to go on." },
				{ question: 'Are you a Client?', answer: 'Press **Client sign in**. You get a link by email, so you need no password.' }
			]
		},
		{
			key: 'lost-password',
			heading: 'Forgot your password?',
			words: 'You can choose a new one from a link that DoulaCloud emails you.',
			steps: [
				'Press **Forgot your password?** on the sign-in screen.',
				'Enter your email address, and press **Send reset link**.',
				'Open the link in the email within an hour.',
				'Enter a new password of 15 characters or more, and press **Reset password**.',
				'Sign in with it. Every device you were signed in on has been signed out.'
			],
			pictures: [
				{ name: 'new-password', alt: 'Reset your password, for maya.okonkwo@people.doula.cloud. The new password must be 15 characters or more, and not a commonly used password.' }
			],
			notes: [
				{
					question: 'Did no email come?',
					answer:
						'Look in your spam folder, and check that you typed the address you sign in with. DoulaCloud shows the same message for any address, even one with no account.'
				},
				{
					question: 'Does it still ask for a code?',
					answer: 'A new password leaves two-factor authentication on. If your phone is gone too, you also need a [recovery code](signing-in#recovery-code).'
				}
			]
		},
		{
			key: 'lost-phone',
			heading: 'Lost your phone?',
			words: [
				'If two-factor authentication was off, sign in on another device as usual. If it was on, you need a recovery code. Where you get one depends on your role.',
				"If you're the Practice's only Owner, use one of the codes you saved from [Your account](your-account#recovery-codes).",
				"If you're one of two or more Owners, ask another Owner for a code. Only an Owner can send one for an Owner.",
				'Everyone else can ask any Owner or Admin. That person opens your name in [Staff](staff), presses **Send a recovery code**, and gets the code by email. Then that person reads it to you on a call.'
			],
			notes: [
				{
					question: 'No code, and nobody to ask?',
					answer: 'Write to hello@doula.cloud from the address you sign in with.'
				},
				{
					question: 'What does the person sending it need?',
					answer: 'Two-factor authentication has to be on for that person too.'
				}
			]
		},
		{
			key: 'recovery-code',
			heading: 'Use a recovery code',
			words: 'The code turns two-factor authentication off, so your password is enough to get in. It also signs you out on every device. DoulaCloud emails you to say so.',
			steps: [
				'Press **Use a recovery code** on the sign-in screen.',
				'Enter your email address and the code, and press **Continue**.',
				'Sign in with your password.',
				'[Turn two-factor authentication on again](your-account#two-factor), with your new phone.'
			],
			pictures: [
				{ name: 'recovery-code', alt: 'Use a recovery code. It asks for your email address and the recovery code. The button is Continue.' }
			],
			notes: [
				{
					question: "Didn't the code work?",
					answer:
						'Check the email address and the code. Each code works once. One from an Owner or an Admin stops working after 24 hours, or when a newer one is sent.'
				}
			]
		}
	],
	next: [{ to: 'your-account' }]
} satisfies HelpSection;
