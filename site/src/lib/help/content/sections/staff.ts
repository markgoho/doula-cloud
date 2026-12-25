import type { HelpSection } from '../../section.js';

export default {
	page: 'staff',
	isFinished: true,
	purpose: [
		{ readers: ['work-alone'], text: 'Your own record is here, and this is where you invite someone when you want help.' },
		{ readers: ['run-a-team'], text: 'See who works at your Practice, invite someone new, and choose what each person can do.' }
	],
	notInMenu: {
		readers: ['on-a-team', 'contractor'],
		text: "Staff isn't in your menu. It's where people are invited and get their roles, and only an Owner or an Admin does that. If your roles need to change, or someone needs an invitation, ask one of them."
	},
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: 'Staff for a doula who works alone. The button is Invite a Staff member. One person is listed: Maya Okonkwo, Owner, Admin and Doula.'
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: 'Staff for someone who runs a team. The button is Invite a Staff member. Below it is a search by name, then 15 people. Renata Alvarez is Owner, Admin and Doula, and Dee Whitlock is Admin. The rest are Doulas, and four of them are contractors.'
		}
	],
	parts: [
		{
			key: 'the-list',
			heading: [
				{ readers: ['work-alone'], text: 'Your record' },
				{ readers: ['run-a-team'], text: "Each person's page" }
			],
			words: [
				{
					readers: ['work-alone'],
					text: "It's just you for now. Press your name to see your Clients and all that you've done here."
				},
				{
					readers: ['run-a-team'],
					text: "Press a name to see that person's Clients and what that person has done. **Change** is there too, for roles, a Doula's color, and whether someone is an employee."
				},
				{ readers: ['run-a-team'], text: 'To put a Doula on a birth, press **Add to a Client**. The Doula gets an email about it.' }
			],
			pictures: [
				{
					name: 'person',
					readers: ['run-a-team'],
					alt: 'Priya Raman. Doula and Employee, each with Change next to it. Under Clients: Add to a Client, then Millie Boyd, due March 22, and Tessa Moreau, due April 16.'
				}
			],
			notes: [
				{
					readers: ['run-a-team'],
					question: 'No **Add to a Client** button?',
					answer: 'It only shows for an employed Doula. A contractor has to say yes first, so [send an Offer](offers#send-an-offer).'
				}
			]
		},
		{
			key: 'invite',
			heading: 'Invite a Staff member',
			words: [
				{ readers: ['work-alone'], text: 'Ready for some help? You can invite another doula, or someone to run the office.' },
				{ readers: ['run-a-team'], text: 'All you need is an email address. The person you invite fills in a name when joining.' }
			],
			steps: [
				'Press **Invite a Staff member**.',
				'Enter the email address.',
				'Check each role that fits. Someone can have more than one.',
				'Choose **Employee** or **Contractor**.',
				'Press **Send invite**.'
			],
			pictures: [
				{
					name: 'invite-work-alone',
					readers: ['work-alone'],
					alt: 'Invite a Staff member. It asks for an email address, the roles, which are Owner, Admin and Doula, and Employee or Contractor. The button is Send invite.'
				},
				{
					name: 'invite-run-a-team',
					readers: ['run-a-team'],
					alt: 'Invite a Staff member. It asks for an email address, the roles, which are Owner, Admin and Doula, and Employee or Contractor. The button is Send invite.'
				}
			],
			notes: [
				{
					question: "Hasn't that person joined yet?",
					answer: 'The link in the email works for 7 days. To send a new one, invite the same address again.'
				},
				{
					question: 'Was it the wrong address?',
					answer: 'Find it on the Staff page under **Pending invitations** and press **Revoke**. The link stops working.'
				},
				{
					readers: ['work-alone'],
					question: 'What changes once someone joins?',
					answer: 'Your screens start to say who does what, and **Offers** shows up in your menu. From then on, the Help for running a team is the one for you.'
				}
			]
		},
		{
			key: 'roles',
			isOnScreen: false,
			heading: 'What each person can do',
			words: [
				"A **Doula** works with Clients. An **Admin** looks after everyone's Clients, Contracts, Invoices and Staff.",
				'An **Owner** can do all of that. Only an Owner can turn on card payments, download all the records, or delete the Practice.',
				{ readers: ['run-a-team'], text: 'Only an Owner can invite another Owner, or change or remove one. An Admin can do it for everyone else.' },
				'An **Employee** sees every Client. A **Contractor** sees only the work that person said yes to. A Contractor who is also an Owner or an Admin sees it all.'
			]
		},
		{
			key: 'lost-phone',
			readers: ['run-a-team'],
			isOnScreen: false,
			heading: 'When someone loses a phone',
			words: [
				"Open that person's page and press **End sessions everywhere**. It signs that person out on every device, so nobody who finds the phone can read about your Clients.",
				'Did the phone have the codes for signing in? Then press **Send a recovery code**. The code comes to your email, and you read it out on a call.',
				'It works once, for 24 hours, and it turns off two-factor authentication for that person. Ask for it to be set up again on the new phone.'
			],
			notes: [
				{
					question: 'No **Send a recovery code** button?',
					answer: "That person signs in with no codes, so there's nothing to recover. For an Owner, only another Owner sees the button."
				},
				{
					question: "Can't send the code?",
					answer: 'You need two-factor authentication on your own account first. Set it up in [Your account](your-account#two-factor).'
				}
			]
		},
		{
			key: 'someone-leaves',
			readers: ['run-a-team'],
			isOnScreen: false,
			heading: 'When someone leaves',
			words: [
				"First [find another Doula](a-clients-care#doulas) for that person's Clients. Then open the person's page and press **Remove from this Practice**.",
				"From that moment the person can't see your Clients, and comes off each Client's care. The notes and visits stay, with the name on them."
			],
			pictures: [
				{
					name: 'remove',
					alt: "Remove from this Practice. Fern Okada loses access to this Practice's Clients immediately. Fern Okada's account, and everything done here, stays."
				}
			],
			notes: [
				{
					question: "Can't remove someone?",
					answer: 'An Offer may still be waiting for that Doula. [Take it back](offers#take-it-back) first.'
				},
				{
					question: 'Are you the one leaving?',
					answer: 'A Practice always needs an Owner. If you are the only one, give someone else that role first.'
				}
			]
		}
	],
	next: [
		{ to: 'on-call' },
		{ to: 'settings' },
		{ to: 'offers', readers: ['run-a-team'] },
		{ to: 'your-account', readers: ['work-alone'] }
	]
} satisfies HelpSection;
