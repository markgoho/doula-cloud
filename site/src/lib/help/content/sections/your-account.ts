import type { HelpSection } from '../../section.js';

export default {
	page: 'your-account',
	purpose: 'Your own details, how you sign in, and notifications. You have one account, even if you work at more than one Practice.',
	screens: [
		{
			name: 'screen',
			alt: "Your account for Maya Okonkwo, a Practice's only Owner. Rows from Name to Notifications on this device, with two-factor authentication on. Below them, Recovery codes and Delete your account."
		}
	],
	parts: [
		{
			key: 'picture-and-name',
			heading: 'Your picture and name',
			words: [
				'To get to this screen, press your name at the foot of the menu, then **Account**. On a phone, press **More**, then **Account**.',
				"Everyone at your Practice sees your picture and name. So do the Clients you're a Doula for.",
				"To correct your name, press **Change** beside it. It changes at every Practice you're part of.",
				'For the picture, choose a JPG or a PNG. DoulaCloud cuts it to a square.'
			]
		},
		{
			key: 'where-you-work',
			heading: 'Where you work',
			words: [
				"This is the state you work from. The sales tax on your Practice's Credits depends on how many of its Staff work in New York. So change this when you move. Credits already bought keep the tax they had.",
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
			key: 'phone-number',
			heading: 'Phone number',
			words: "You don't have to give one. If you do, Owners, Admins and the other Doulas on a birth with you can see it and call you."
		},
		{
			key: 'email-address',
			heading: 'Email address',
			words: [
				'You sign in with this address, and DoulaCloud writes to you there.',
				"If you haven't verified it yet, press **Send a new verification link** and open the link in the email. It works for 24 hours."
			],
			notes: [
				{ question: 'Did no email come?', answer: "Look in your spam folder. DoulaCloud sends the link only if your address isn't verified yet." },
				{
					question: 'Do you need a different address?',
					answer: 'Press **Change**, enter the new address, then your password. You sign in with the new one from then on. Open the link DoulaCloud sends there, to verify it.'
				},
				{ question: 'Does it say the address already has an account?', answer: 'Each address belongs to one account. Use a different one, or sign in with that account.' }
			]
		},
		{
			key: 'two-factor',
			heading: 'Two-factor authentication',
			words: [
				"With this on, you sign in with your password and a code from an app on your phone. If someone learns your password, it isn't enough to get in."
			],
			steps: [
				'Get an authenticator app for your phone. Google Authenticator and Microsoft Authenticator are both free.',
				'Press **Set up** next to **Two-factor authentication**.',
				'Enter your password, and press **Continue**.',
				"Scan the QR code with the app. If you're on the same phone, press **Add DoulaCloud to the app** instead.",
				'Enter the 6-digit code the app shows, and press **Confirm and turn on**.'
			],
			pictures: [
				{ name: 'set-up', alt: 'Set up two-factor authentication. On a computer, open the authenticator app on your phone, add an account, and point the camera at this QR code. The code is below.' }
			],
			notes: [
				{
					question: 'Asked to verify your email address first?',
					answer: 'Open the link DoulaCloud sent you, then come back and press **I have verified my email address**. After 24 hours the link stops working, so press **Send a new verification link**.'
				},
				{
					question: 'Did nothing open when you pressed it?',
					answer: 'Press **Copy key**. In the app, add an account, choose to enter a setup key, and paste it there.'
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
					answer: "The Clients you're a Doula for. An Owner or an Admin also hears from a Client who has no Doula."
				},
				{
					question: 'No **Turn on** button?',
					answer:
						"On an iPhone or iPad, [add DoulaCloud to your Home Screen](your-account#phone) first, and open it from there. If it says **Blocked by your browser**, allow notifications for DoulaCloud in your browser's settings, then reload. If it says **Not supported by this browser**, use a newer one, such as Chrome or Safari."
				}
			]
		},
		{
			key: 'another-practice',
			heading: 'Go to another Practice',
			isOnScreen: false,
			words: 
				'If you work at more than one, go back to your Practice first. Then press its name in the menu and pick the other one. On a phone, the name is at the top of the screen.'
		},
		{
			key: 'phone',
			heading: 'Add DoulaCloud to your phone',
			isOnScreen: false,
			words: [
				"DoulaCloud isn't in an app store. You add it to your Home Screen from your browser, and it opens like any other app.",
				'On an Android phone, open DoulaCloud in Chrome and tap the menu with three dots. Tap Install and create shortcut, then Install. An older phone may say Install app or Add to Home screen.',
				'On an iPhone or iPad, the steps are a little longer:'
			],
			steps: [
				'Open DoulaCloud in Safari.',
				"Tap the Share button. If you don't see it, tap the menu button next to the address, then Share.",
				"Scroll down, and tap Add to Home Screen. If it isn't there, tap More or Edit Actions to find it.",
				'If you see Open as Web App, turn it on.',
				'Tap Add.'
			],
			notes: [
				{
					question: 'Want notifications on your iPhone or iPad?',
					answer: 'They come only when you open DoulaCloud from the Home Screen. Open it from there, then [turn them on](your-account#notifications).'
				}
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
				},
				{
					question: 'Did your Practice get a second Owner?',
					answer: 'The codes you saved stop working then. From that day, the other Owner can send you one.'
				}
			]
		},
		{
			key: 'delete-your-account',
			heading: 'Delete your account',
			words: [
				"This ends your place at every Practice at once, and signs you out on every device. You can't undo it, so DoulaCloud asks you to confirm.",
				"Your name, email address, phone number, picture, NPI and certification are deleted from your account. You can't sign in again. Your email address stays only on your invitation and in the record of emails sent to you.",
				'You come off the care of every Client you were with, and any open Offer to you is withdrawn.',
				'The work you did stays with each Practice, such as Visits, Messages and Contracts. Staff see "a former colleague" where your name was. A Client sees that it came from your Practice.',
				'A few things keep your name. A Superbill already issued does, with your NPI and certification. So do words someone typed, such as a Contract that names you or a Practice with your name. DoulaCloud also keeps a record that your account existed and that you deleted it. The [privacy policy](/privacy) says more.'
			],
			notes: [
				{
					question: "Are you a Practice's only Owner?",
					answer:
						"You can't delete your account yet. Make someone else an Owner first, or delete the Practice. A Practice can be restored for 30 days, so you have to wait until those are over."
				},
				{
					question: 'Are you leaving just one Practice?',
					answer: "Keep your account. Ask an Owner to remove you from that Practice. An Admin can do it too, unless you're an Owner. If you have an open Offer there, answer it first."
				},
				{
					question: 'Are you an Owner or an Admin who is leaving?',
					answer: 'You can remove yourself in [Staff](staff), as long as the Practice still has an Owner after that.'
				},
				{
					question: 'Will your Practice know?',
					answer: 'DoulaCloud sends no email about it. Tell an Owner or an Admin first, so someone can take over your Clients and the Visits you have booked.'
				}
			]
		}
	],
	related: [{ to: 'signing-in' }, { to: 'settings' }]
} satisfies HelpSection;
