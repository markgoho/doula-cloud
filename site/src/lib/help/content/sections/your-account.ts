import type { HelpSection } from '../../section.js';

export default {
	page: 'your-account',
	isFinished: true,
	purpose: 'Your own details, how you sign in, and notifications. You have one account, even if you work at more than one Practice.',
	screens: [
		{
			name: 'screen',
			alt: "Your account for Maya Okonkwo, a Practice's only Owner. Rows from Name to Notifications on this device, with two-factor authentication on. Below them, Recovery codes and Delete your login."
		}
	],
	parts: [
		{
			key: 'picture-and-name',
			heading: 'Your picture and name',
			words: [
				'To get to this screen, press your name at the foot of the menu, then **Account**. On a phone, press **More** first.',
				'Everyone at your Practice sees your picture and name. So does a Client who has a Visit with you, or had one. For the picture, choose a JPG or a PNG. DoulaCloud cuts it to a square.'
			]
		},
		{
			key: 'where-you-work',
			heading: 'Where you work',
			words: [
				"This is the state you work from. It sets the sales tax on your Practice's Credits, so change it when you move. Credits already bought keep the tax they had.",
				'An Owner or an Admin can see your state, but only you can change it.'
			]
		},
		{
			key: 'npi-and-certification',
			heading: 'NPI and certification',
			words:
				'An NPI is the number that tells an insurer who gave the care. Yours goes on a Superbill, and so does your certification. You can leave out both, but an insurer is likely to turn down a Superbill with no NPI.',
			notes: [
				{
					question: "Won't your NPI save?",
					answer:
						'DoulaCloud looks it up in the public NPI Registry, and it has to be active there. If the name there differs from yours, check the number. If it is yours, press **Go on with this NPI**.'
				}
			]
		},
		{
			key: 'email-address',
			heading: 'Email address',
			words: [
				'You sign in with this address, and DoulaCloud writes to you there.',
				"If you haven't verified it yet, press **Send a new verification link** and open the link in the email. It works for 24 hours."
			],
			notes: [
				{ question: 'Did no email come?', answer: 'If your address is already verified, DoulaCloud sends nothing. If it isn\'t, look in your spam folder.' },
				{ question: 'Do you need a different address?', answer: "You can't change it in the app. Write to hello@doula.cloud." }
			]
		},
		{
			key: 'two-factor',
			heading: 'Two-factor authentication',
			words: [
				"With this on, you sign in with your password and a code from an app on your phone. If someone learns your password, it isn't enough to get in."
			],
			steps: [
				'Get an authenticator app, such as Google Authenticator or 1Password.',
				'Press **Set up** next to **Two-factor authentication**.',
				'Enter your password, and press **Continue**.',
				'Scan the QR code with the app. If you\'re on the same phone, copy the key below it into the app.',
				'Enter the 6-digit code the app shows, and press **Confirm and turn on**.'
			],
			pictures: [
				{ name: 'set-up', alt: 'Set up two-factor authentication. Scan this QR code with an authenticator app, such as Google Authenticator or 1Password. The code is below.' }
			],
			notes: [
				{
					question: 'Asked to verify your email address first?',
					answer: 'Open the link DoulaCloud sent you. Then come back and press **I have verified my email address**.'
				},
				{
					question: 'Do you have to turn it on?',
					answer:
						"Only if your Practice requires it. Then you can't open the Practice until you do. An Owner or an Admin also needs it for a few things, such as downloading the list of Clients."
				},
				{
					question: 'Are you getting a new phone?',
					answer:
						'While you still have the old one, press **Remove**, then set it up again on the new one. Removing it signs you out everywhere. If the old phone is gone, see [Lost your phone](signing-in#lost-phone).'
				}
			]
		},
		{
			key: 'notifications',
			heading: 'Notifications on this device',
			words: [
				"Get a notification when a Client writes to you. It says you have a new message, and never who it's from.",
				'Press **Turn on**, then allow it when your browser asks. This is for one device, so do it on your phone and your computer if you use both.'
			],
			notes: [
				{
					question: 'Whose messages do you hear about?',
					answer: "The Clients whose work you're on. An Owner or an Admin also hears from a Client who has no Doula."
				},
				{
					question: 'No **Turn on** button?',
					answer:
						"On an iPhone, [add DoulaCloud to your Home Screen](your-account#phone) first. If it says **Blocked by your browser**, allow notifications for DoulaCloud in your browser's settings, then reload."
				}
			]
		},
		{
			key: 'phone',
			heading: 'Add DoulaCloud to your phone',
			isOnScreen: false,
			words: [
				"DoulaCloud isn't in an app store. You add it to your Home Screen from your browser, and it opens like any other app.",
				'On an iPhone or iPad, open DoulaCloud in Safari. Tap Share, then tap Add to Home Screen.',
				'On an Android phone, open DoulaCloud in Chrome. Tap the menu, then tap Install app or Add to Home screen.',
				'An iPhone sends you notifications only from the Home Screen. So add DoulaCloud there, open it from there, and then [turn them on](your-account#notifications).'
			]
		},
		{
			key: 'recovery-codes',
			heading: 'Recovery codes',
			words: 'If you lose your phone, one of these codes gets you back in. You get ten, and each one works once. Save them before you need them.',
			steps: [
				'Press **Show my recovery codes**.',
				'Press **Show a new set**. Any codes you saved before stop working.',
				"Press **Download these codes**, or write them down. You can't see the same set again.",
				"Keep them somewhere that isn't your phone."
			],
			notes: [
				{
					question: 'No **Recovery codes** on your screen?',
					answer:
						"They're there only if you're a Practice's one Owner and have two-factor authentication on. Anyone else [gets a code from an Owner or an Admin](signing-in#lost-phone)."
				}
			]
		},
		{
			key: 'delete-your-login',
			heading: 'Delete your login',
			words: [
				"This ends your place at every Practice at once, and signs you out on every device. You can't undo it, so DoulaCloud asks you to confirm.",
				"Your name, picture, NPI and certification are deleted, and you can't sign in again. You come off the care of every Client you were with, and any open Offer to you is withdrawn. Your email address stays on your invitation and in the record of emails sent to you.",
				'The work you did stays with each Practice, such as Visits, Messages and Contracts. Staff see "a former colleague" where your name was. A Client sees that it came from your Practice.',
				'A few things keep your name. A Superbill already issued does, with your NPI and certification. So do words someone typed, such as a Contract that names you. DoulaCloud also keeps a record that your account existed and that you deleted it. The [privacy policy](/privacy) says more.'
			],
			notes: [
				{
					question: "Are you a Practice's only Owner?",
					answer:
						"You can't delete your login yet. Make someone else an Owner first, or delete the Practice. A Practice can be restored for 30 days, so you have to wait until those are over."
				},
				{
					question: 'Are you leaving just one Practice?',
					answer: "Keep your login. Ask an Owner to remove you from that Practice. An Admin can do it too, unless you're an Owner."
				},
				{
					question: 'Will your Practice know?',
					answer: 'DoulaCloud sends no email about it. Tell an Owner or an Admin first, so someone can take over your Clients and the Visits you have booked.'
				}
			]
		}
	],
	next: [{ to: 'signing-in' }, { to: 'settings' }]
} satisfies HelpSection;
