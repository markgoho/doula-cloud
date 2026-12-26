import type { HelpSection } from '../../section.js';

export default {
	page: 'a-clients-page',
	purpose: 'Everything about one Client: contact details, care so far, and the notes you keep.',
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: "A Client's page for a doula who works alone. Elena Marchetti, 37 weeks, due March 21, with a phone number. Seven tabs start with Summary, which is open. It has Visits, plans, Messages, Contract and Invoices, then On call, Details and Care. Below are About and Activity."
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: "A Client's page for someone who runs a team. Millie Boyd, 37 weeks, due March 22, with a phone number. Seven tabs start with Summary, which is open. It has Visits, plans, Messages, Contract and Invoices, then On call, Doulas, Details and Care. Below are About and Activity."
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: "A Client's page for a doula on a team. Millie Boyd, 37 weeks, due March 22, with a phone number. Seven tabs start with Summary, which is open. It has Visits, plans, Messages, Contract and Invoices, then On call, Doulas, Details and Care. Below are About and Activity."
		},
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: "A Client's page for a contractor. Morgan Grier, 37 weeks, due March 20. Seven tabs start with Summary, which is open. It has Visits, plans, Messages, Contract and Invoices, then On call, Doulas, Details and Care. Below are About and Activity."
		}
	],
	parts: [
		{
			key: 'care',
			heading: "The Client's care",
			words: [
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: "The page opens on **Summary**. Each line in the first box says where one thing stands, like the next Visit or what's owed. Press it to see the rest." },
				{ readers: ['contractor'], text: 'The page opens on **Summary**. Each line in the first box says where one thing stands, like the next Visit. Press it to see the rest.' },
				'On a computer, the same things are in the tabs above it. [A Client\'s care](a-clients-care) goes through them one by one.',
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'If this Client had care before, it is lower down, under **Other care**. Press it to look back.' }
			]
		},
		{
			key: 'details',
			heading: 'Contact details',
			words: [
				'The phone number is at the top. Tap it to call. The email address and home address are under **Details**.',
				"Press **Edit** next to **Details** to change one, or fill in one that's missing. The same place keeps a history of what was changed, and who changed it."
			],
			notes: [
				{
					readers: ['contractor'],
					question: "Can't find a Client?",
					answer: "You can open only the Clients you're on. If you think you should be on one, ask your Practice."
				},
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'No Client to open yet?',
					answer: 'This page is there once your Practice has its first Client. You can add one from [Clients](clients#add-a-client).'
				},
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'Is there no **Details**?',
					answer: "The page is shorter until care starts. The contact details are all at the top then, with **Edit** next to the Client's name."
				}
			]
		},
		{
			key: 'invite-the-client',
			heading: 'Invite the Client to sign in',
			isOnScreen: false,
			words: [
				'A Client who signs in can write to you, and see the Visits, the Birth Plan and the Contract. Any Invoices are there too.',
				'Press **Edit** next to **Details**, find **Client sign-in**, and press **Send an invite**. The email has a link that works for 7 days. If it runs out, press **Send again**.'
			],
			pictures: [{ name: 'sign-in', alt: 'How to reach Leila. An email address, a phone number with Send a text, and Client sign-in, Not invited, with Send an invite.' }],
			notes: [
				{
					question: 'No **Send an invite** button?',
					answer: 'The Client needs an email address on this page, and care that has been started. Once the Client has an account, the button goes away.'
				}
			]
		},
		{
			key: 'add-care',
			readers: ['work-alone', 'run-a-team', 'on-a-team'],
			heading: 'Add care',
			words: [
				{ readers: ['work-alone', 'run-a-team'], text: "Use this for a new Client's first care, and again for the next baby. It can be a birth, or postpartum care on its own. If the Client only wants more care for a birth you already have, [add it to the Contract](contracts#add-care-to-a-contract)." },
				{ readers: ['on-a-team'], text: "Use this to ask for a new Client's first care, or for a past Client's next baby. Every Owner and Admin gets an email, and care begins once one of them says yes." }
			],
			steps: [
				'Press **Add care**.',
				'Choose **Birth** or **Postpartum**.',
				'Enter the due date. For postpartum care you can leave it out.',
				{ readers: ['run-a-team'], text: "Choose the Doula, or **No Doula** if you don't know yet." },
				{ readers: ['on-a-team'], text: "Choose yourself as the Doula, or **No Doula** if it's for someone else. You can add a note for the Owners and Admins." },
				{ readers: ['work-alone', 'run-a-team'], text: 'Press **Add care** again. It uses 1 [Credit](settings/credits).' },
				{ readers: ['on-a-team'], text: 'Press **Ask to add care**.' }
			],
			pictures: [
				{ name: 'start-work-alone', readers: ['work-alone'], alt: 'It asks for the kind of care, Birth or Postpartum, the due date, who the Doula is, with you already chosen, and a note, which is optional. The button is Add care.' },
				{ name: 'start', readers: ['run-a-team'], alt: 'It asks for the kind of care, Birth or Postpartum, the due date, who the Doula is, and a note, which is optional. The button is Add care.' },
				{ name: 'start-on-a-team', readers: ['on-a-team'], alt: 'It asks for the kind of care, Birth or Postpartum, the due date, who the Doula is, and a note that an Owner or an Admin reads. The button is Ask to add care.' }
			],
			notes: [
				{
					question: 'Does it say the Client already has care for this birth?',
					answer: [
						{ readers: ['work-alone', 'run-a-team'], text: "Then you don't need a second Credit. Press the line to open that care, and [add to its Contract](contracts#add-care-to-a-contract). If it's another baby, press **It's a different birth**." },
						{ readers: ['on-a-team'], text: "Then ask an Owner or an Admin to add to the Contract for that care. If it's another baby, press **It's a different birth**." }
					]
				},
				{
					readers: ['work-alone', 'run-a-team'],
					question: 'No Credits left?',
					answer: 'You have to buy one before the care can start. The page keeps what you typed while you do. You can see what one costs on the [pricing page](/pricing).'
				},
				{
					readers: ['run-a-team'],
					question: 'Is the Doula a contractor?',
					answer: "A contractor has to say yes first, so there's no name to choose here. Choose **No Doula**, press **Add care**, then [send an Offer](offers#send-an-offer)."
				},
				{
					readers: ['run-a-team'],
					question: 'Did a Doula ask to add it?',
					answer: 'The request is on this page, marked **Waiting for approval**. Press **Approve or decline** on it.'
				},
				{
					readers: ['on-a-team'],
					question: 'Changed your mind?',
					answer: 'While it says **Waiting for approval**, you can withdraw what you asked for. The button is on the request.'
				}
			]
		},
		{
			key: 'notes',
			heading: 'Notes',
			words: [
				{ readers: ['work-alone'], text: 'Keep what you want to remember here, like an allergy or who to call. The Client never sees these notes. Press **Add a note** to write one.' },
				{ readers: ['run-a-team', 'on-a-team', 'contractor'], text: 'Keep what the next Doula should know here, like an allergy or who to call. Press **Add a note** to write one.' },
				{ readers: ['run-a-team', 'on-a-team', 'contractor'], text: 'The Client never sees these notes. The Owner, Admins and employees do, and so does any contractor on this Client.' }
			],
			notes: [
				{
					readers: ['run-a-team', 'on-a-team', 'contractor'],
					question: "Can't change a note?",
					answer: [
						{ readers: ['run-a-team'], text: 'Only the person who wrote a note can change it. You can still remove it, and it can\'t be brought back.' },
						{ readers: ['on-a-team', 'contractor'], text: 'Only the person who wrote a note can change it. An Owner or an Admin can remove it.' }
					]
				}
			]
		},
		{
			key: 'practice-questions',
			heading: 'Practice questions',
			words: [
				{ readers: ['work-alone', 'run-a-team'], text: "These are the things you ask every Client, like allergies or a partner's name. Press **Answer** to fill them in. Once one has an answer, the button says **Edit**." },
				{ readers: ['on-a-team', 'contractor'], text: "These are the things your Practice asks every Client, like allergies or a partner's name. Press **Answer** to fill them in. Once one has an answer, the button says **Edit**." },
				{ readers: ['work-alone', 'run-a-team'], text: 'You choose the questions yourself, in [Settings](settings/client-fields), and they show up for every Client. If you have none yet, press **Add a question**.' },
				{ readers: ['on-a-team', 'contractor'], text: 'An Owner or an Admin chooses the questions.' }
			]
		},
		{
			key: 'latest',
			heading: 'Activity',
			words: [
				'The last few things that happened with this Client, with who did each one. Press **All activity** to see everything.'
			]
		},
		{
			key: 'join-two-records',
			readers: ['work-alone', 'run-a-team'],
			heading: 'The same Client twice',
			isOnScreen: false,
			words: "If one person ended up with two records, you can join them. Press **Edit** next to **Details**, then **Find the other record**, and check that it's the right one. Joining can't be undone."
		},
		{
			key: 'erase-a-client',
			readers: ['work-alone', 'run-a-team'],
			heading: "Erase a Client's data",
			isOnScreen: false,
			words: [
				{ readers: ['work-alone'], text: 'If a Client asks you to delete what you hold, press **Edit** next to **Details** and go to **Erase data**.' },
				{ readers: ['run-a-team'], text: 'If a Client asks you to delete what you hold, an Owner can do it. An Admin can\'t. Press **Edit** next to **Details** and go to **Erase data**.' },
				'It removes the name, contact details, date of birth, answers and the notes on this page. The Visits stay with their notes, and so do signed Contracts and Invoices.',
				"Messages keep their words, even where they name the Client. A Contract that isn't signed yet is voided. None of this can be undone."
			],
			notes: [
				{
					question: "Can't erase it yet?",
					answer: 'Any open Invoice has to be paid or voided first. You also need two-factor authentication. You turn it on in [Your account](your-account#two-factor).'
				}
			]
		}
	],
	related: [{ to: 'a-clients-care' }, { to: 'clients' }, { to: 'contracts' }]
} satisfies HelpSection;
