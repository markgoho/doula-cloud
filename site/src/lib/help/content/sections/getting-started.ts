import type { HelpSection } from '../../section.js';

export default {
	page: 'getting-started',
	purpose: [
		{ readers: ['work-alone'], text: 'Sign up, get your Practice ready, and add your first Client.' },
		{ readers: ['run-a-team'], text: 'Start a new Practice on DoulaCloud, or join one that has invited you.' },
		{ readers: ['on-a-team', 'contractor'], text: 'Join the Practice that invited you, and find your way around.' }
	],
	parts: [
		{
			key: 'set-up-your-practice',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Set up your Practice',
			words: [
				{ readers: ['work-alone'], text: "Your Practice is the business your Clients hire, even when that's only you. Setting it up takes a few minutes, and you don't need a card." },
				{ readers: ['run-a-team'], text: "Only one person does this, and that person becomes the Practice's first Owner. If a Practice has invited you, go to [Accept an invitation](getting-started#accept-an-invitation) instead." }
			],
			steps: [
				'Go to app.doula.cloud/signup.',
				'Enter your name, your email address and a password of 15 characters or more. Then press **Continue**.',
				"Enter your Practice's name. Leave it empty if you go by your own name.",
				'Choose the state you work from, and check the timezone.',
				'Look over your answers, and press **Create your Practice**.'
			],
			pictures: [
				{
					name: 'check-work-alone',
					readers: ['work-alone'],
					alt: 'Check your answers. Name, Maya Okonkwo. Email address, maya.okonkwo@people.doula.cloud. Practice name, Okonkwo Birth Support. State you work from, New York. Timezone, Eastern time. Each has a Change link. The button is Create your Practice.'
				},
				{
					name: 'check-run-a-team',
					readers: ['run-a-team'],
					alt: 'Check your answers. Name, Renata Alvarez. Email address, renata.alvarez@people.doula.cloud. Practice name, Lantern Street Doulas. State you work from, New York. Timezone, Eastern time. Each has a Change link. The button is Create your Practice.'
				}
			],
			notes: [
				{
					question: 'Did you get an email with a link?',
					answer: "Open it within 24 hours, so DoulaCloud knows the address is yours. You can't start care with your first Client until you do. For a new link, go to [Your account](your-account#email-address)."
				},
				{
					question: 'Not sure about the name?',
					answer: 'Clients see it, so pick one they know you by. You can change it later in [Settings](settings/name).'
				}
			]
		},
		{
			key: 'add-your-first-client',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Add your first Client',
			words: [
				"You land on [Overview](overview). Press **Add your first Client**, and you're on your way. [Add a Client](clients#add-a-client) has the steps.",
				'Adding a Client is free. When you start the care, it uses 1 Credit, and your first Practice comes with 3. After that you buy more, and the [pricing page](/pricing) says what they cost.'
			],
			pictures: [
				{
					name: 'first-overview',
					alt: 'Overview on the first day. The button is Add your first Client. Your roles: Owner, Admin, Doula. Adding a Client: Free. 1 Credit: 1 birth, or postpartum care on its own. Your first three: Free, birth or postpartum.'
				}
			],
			notes: [
				{
					question: 'Is your menu short?',
					answer: 'It has only Overview, Staff and Settings at first. The rest shows up once you have a Client.'
				}
			]
		},
		{
			key: 'get-ready',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Get the rest ready',
			words: [
				"None of this has to come first. Do each one in Settings when you're about to need it.",
				'Before you send a Contract, write [your terms](settings/contract-template) and set [your rates](settings/rates).',
				"To take cards, [connect to Stripe](settings/payments). If you're paid by cash or check, you can skip that.",
				'You also choose when on call starts. The [on-call rule](on-call#on-call-rule) says week 37 until you change it.',
				'Want new families to find you? Turn on your [request link](settings/request-link), and put it on your website or in your Instagram bio.'
			]
		},
		{
			key: 'invite-your-team',
			readers: ['run-a-team'],
			heading: 'Invite your team',
			words: [
				'Everyone needs a sign-in of their own, so [invite each person](staff#invite) from Staff. You choose what [each one can do](staff#roles).',
				'You can also start with a birth. [Send an Offer](offers#send-an-offer) to a contractor who is new to you. Joining to answer it puts that Doula on your Staff.'
			]
		},
		{
			key: 'accept-an-invitation',
			readers: ['run-a-team', 'on-a-team', 'contractor'],
			heading: 'Accept an invitation',
			words: [
				{ readers: ['run-a-team'], text: 'If a Practice invited you to be an Owner or an Admin, this is all you do. The Practice is already set up.' },
				{ readers: ['on-a-team'], text: 'Your Practice sends you an email with a link. It works for 7 days.' },
				{ readers: ['contractor'], text: 'A Practice can invite you to join, or send you an Offer for a birth. Either one comes by email. This is what to do with an invitation.' }
			],
			steps: [
				'Open the link in the email.',
				"Check that it's the right Practice, and enter your name.",
				'Choose the state you work from.',
				'Create a password of 15 characters or more.',
				'Press **Accept invite**.'
			],
			pictures: [
				{
					name: 'join',
					alt: 'Join Lantern Street Doulas. It says the invite is to join as a Doula, and which address it was sent to. It asks for a first name, a last name, a state and a password. The button is Accept invite.'
				}
			],
			notes: [
				{
					question: 'Do you use DoulaCloud already?',
					answer: 'If the invitation came to the address you sign in with, it asks only for your password. You keep one account, and your other Practices stay as they are.'
				},
				{
					question: "Doesn't the link work?",
					answer: 'It works once, and for 7 days. A newer invitation also turns off the old link. Ask the Practice to send it again.'
				},
				{
					question: 'Did it go to the wrong address?',
					answer: 'The address it was sent to is the one you sign in with. If you want another one, ask the Practice to invite that address before you accept.'
				}
			]
		},
		{
			key: 'start-with-an-offer',
			readers: ['contractor'],
			heading: 'Start with an Offer',
			words: [
				'An Offer from a Practice you have not worked with comes with a link and a 6-digit code. Open the link, enter the code, and press **Open offer**.',
				'You see the fee, the area, the due date and the terms before you decide. To take the birth, press **Join and accept**. If the family picks the Doula, the button says **Join and answer**.',
				"You then join the Practice, with the same steps as an invitation. After that, find the Offer on [Offers](offers#to-answer) and press **Accept**. It isn't yours until you do. If the family picks, press **I'm available** instead, and it's yours once the Practice books you.",
				'To say no, press **Decline**. You need no account for that.'
			]
		},
		{
			key: 'your-details',
			readers: ['on-a-team', 'contractor'],
			heading: 'Check your account',
			words: [
				'Your account belongs to you, not to the Practice. Add [a picture](your-account#picture-and-name), so Clients know who is coming.',
				'If you have an NPI or a certification, [add those too](your-account#npi-and-certification). Insurers look for them.'
			],
			notes: [
				{
					question: 'Asked to set up two-factor authentication?',
					answer: 'Some Practices require it. You need an app on your phone, and [these steps](your-account#two-factor) show you how.'
				}
			]
		},
		{
			key: 'find-your-work',
			readers: ['on-a-team', 'contractor'],
			heading: 'Find your work',
			words: [
				{ readers: ['on-a-team'], text: "Start each day on [Overview](overview). It has your next Visits, new messages from your Clients, and tonight's births when you're on call." },
				{ readers: ['on-a-team'], text: "Your Practice can put you on a birth, and you get an email when it does. Your [Clients](clients#choose-who-you-see) list opens on your own, and you can look at everyone's." },
				{ readers: ['contractor'], text: 'New births come to you as [Offers](offers), and you say yes or no to each. Once a birth is yours, that Client is on your [Clients](clients) list.' },
				{ readers: ['contractor'], text: "Start each day on [Overview](overview). It has the next Visits, new messages, any Offer waiting for an answer, and tonight's births when you're on call." },
				"If there's a day you can't be reached, [add it as time away](on-call#add-time-away)."
			],
			notes: [
				{
					question: 'Is your menu short?',
					answer: [
						{ readers: ['on-a-team'], text: 'While the Practice has no Clients at all, you see only Overview and Settings. The rest shows up with the first one, and you can [add that Client](clients#add-a-client) yourself.' },
						{ readers: ['contractor'], text: 'While the Practice has no Clients at all, you see only Overview and Settings. The rest shows up with the first one.' }
					]
				}
			]
		},
		{
			key: 'on-your-phone',
			heading: 'Put it on your phone',
			words: [
				"DoulaCloud isn't in an app store, but it can sit on your Home Screen like any other app. Here is [how to add it](your-account#phone).",
				'Then [turn on notifications](your-account#notifications), so you know when a Client writes to you.'
			]
		}
	],
	related: [
		{ to: 'overview' },
		{ to: 'clients' },
		{ to: 'settings', readers: ['work-alone', 'run-a-team'] },
		{ to: 'on-call', readers: ['on-a-team'] },
		{ to: 'offers', readers: ['contractor'] }
	]
} satisfies HelpSection;
