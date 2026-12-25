import type { HelpSection } from '../../section.js';

export default {
	page: 'a-clients-page',
	isFinished: true,
	purpose: 'Everything about one Client: contact details, care so far, and the notes you keep.',
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: "A Client's page for a doula who works alone. Elena Marchetti, with a phone number and an email address. Below are Care, with one birth, then Notes, Practice questions and Latest."
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: "A Client's page for someone who runs a team. Millie Boyd, with a phone number, an email address and a home address. Below are Care, with one birth, then Notes, Practice questions and Latest."
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: "A Client's page for a doula on a team. Millie Boyd, with a phone number, an email address and a home address. Below are Care, with one birth, then Notes, Practice questions and Latest."
		},
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: "A Client's page for a contractor. Morgan Grier, with an email address. Below are Care, with one birth, then Notes, Practice questions and Latest."
		}
	],
	parts: [
		{
			key: 'details',
			heading: 'Contact details',
			words: [
				'The phone number, email address and home address are at the top. Tap the number to call.',
				"Press **Edit** to change a detail or fill in one that's missing. The same place keeps a history of what was changed, and who changed it."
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
				}
			]
		},
		{
			key: 'invite-the-client',
			heading: 'Invite the Client to sign in',
			isOnScreen: false,
			words: [
				'A Client who signs in can write to you, and see the Visits, the Birth Plan and the Contract. Any Invoices are there too.',
				'Press **Edit**, find **Client sign-in**, and press **Send an invite**. The email has a link that works for 7 days. If it runs out, press **Send again**.'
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
			key: 'care',
			heading: 'Care',
			words: [
				'Each card is one birth, or one stretch of postpartum care. It shows the due date, the next Visit and whether the Contract is signed.',
				"Press the card to open [the Client's care](a-clients-care), where you do the day-to-day work. The buttons on it go straight to Messages, the Birth Plan or the Care Plan.",
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Care that has ended is below the cards, under **Past**. Press it to look back.' }
			],
			pictures: [
				{ name: 'care-work-alone', readers: ['work-alone'], alt: 'Birth, Active, 37 weeks, due March 21. Visit March 6 at 10 AM. Contract signed December 1, 2026. $900, due March 14. The buttons are Messages, Birth Plan and Care Plan.' },
				{ name: 'care-run-a-team', readers: ['run-a-team'], alt: 'Birth, Active, 37 weeks, due March 22. Bethany Kroll and Priya Raman. Visit March 5 at 11 AM. Contract signed January 5. $750, due March 16. The buttons are Messages with 2 new, Birth Plan and Care Plan.' },
				{ name: 'care-on-a-team', readers: ['on-a-team'], alt: 'Birth, Active, 37 weeks, due March 22. Bethany Kroll and Priya Raman. Visit March 5 at 11 AM. Contract signed January 5. $750, due March 16. The buttons are Messages with 2 new, Birth Plan and Care Plan.' },
				{ name: 'care-contractor', readers: ['contractor'], alt: 'Birth, Active, 37 weeks, due March 20. Marisol Terrazas and Lena Vasquez. Visit March 6 at 7:30 AM. Contract signed January 15. The buttons are Messages, Birth Plan and Care Plan.' }
			]
		},
		{
			key: 'start-new-work',
			readers: ['work-alone', 'run-a-team', 'on-a-team'],
			heading: 'Start new work',
			words: [
				{ readers: ['work-alone', 'run-a-team'], text: "Use this for a new Client's first care, and again when a past Client comes back. Each birth is its own piece of care, and so is postpartum care on its own." },
				{ readers: ['on-a-team'], text: "Use this to ask for a new Client's first care, or for a past Client's next baby. Every Owner and Admin gets an email, and care begins once one of them says yes." }
			],
			steps: [
				'Press **Start new work**.',
				'Choose **Birth** or **Postpartum**.',
				'Enter the due date. For postpartum care you can leave it out.',
				{ readers: ['run-a-team'], text: "Choose the Doula, or **No Doula** if you don't know yet." },
				{ readers: ['on-a-team'], text: "Choose yourself as the Doula, or **No Doula** if it's for someone else. You can add a note for the Owners and Admins." },
				{ readers: ['work-alone', 'run-a-team'], text: 'Press **Start new work** again. It uses 1 [Credit](settings#credits).' },
				{ readers: ['on-a-team'], text: 'Press **Ask to start new work**.' }
			],
			pictures: [
				{ name: 'start-work-alone', readers: ['work-alone'], alt: 'It asks for the kind of work, Birth or Postpartum, the due date, who the Doula is, with you already chosen, and a note, which is optional. The button is Start new work.' },
				{ name: 'start', readers: ['run-a-team'], alt: 'It asks for the kind of work, Birth or Postpartum, the due date, who the Doula is, and a note, which is optional. The button is Start new work.' },
				{ name: 'start-on-a-team', readers: ['on-a-team'], alt: 'It asks for the kind of work, Birth or Postpartum, the due date, who the Doula is, and a note that an Owner or an Admin reads. The button is Ask to start new work.' }
			],
			notes: [
				{
					readers: ['work-alone', 'run-a-team'],
					question: 'No Credits left?',
					answer: 'You have to buy one before the care can start. The page keeps what you typed while you do. You can see what one costs on the [pricing page](/pricing).'
				},
				{
					readers: ['run-a-team'],
					question: 'Is the Doula a contractor?',
					answer: "A contractor has to say yes first, so there's no name to choose here. Choose **No Doula**, start the work, then [send an Offer](offers#send-an-offer)."
				},
				{
					readers: ['run-a-team'],
					question: 'Did a Doula ask to start it?',
					answer: 'The request is under **Care**, marked **Waiting for approval**. Press **Approve or refuse** on it.'
				},
				{
					readers: ['on-a-team'],
					question: 'Changed your mind?',
					answer: 'While it says **Waiting for approval**, you can withdraw what you asked for. The button is on the request, under **Care**.'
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
				{ readers: ['work-alone', 'run-a-team'], text: 'You choose the questions yourself, in [Settings](settings#client-fields), and they show up for every Client. If you have none yet, press **Add a question**.' },
				{ readers: ['on-a-team', 'contractor'], text: 'An Owner or an Admin chooses the questions.' }
			]
		},
		{
			key: 'latest',
			heading: 'Latest',
			words: [
				'The last few things that happened with this Client, with who did each one. Press **All activity** to see everything.'
			]
		},
		{
			key: 'join-two-records',
			readers: ['work-alone', 'run-a-team'],
			heading: 'The same Client twice',
			isOnScreen: false,
			words: "If one person ended up with two records, you can join them. Press **Edit**, then **Find the other record**, and check that it's the right one. Joining can't be undone."
		},
		{
			key: 'erase-a-client',
			readers: ['work-alone', 'run-a-team'],
			heading: "Erase a Client's data",
			isOnScreen: false,
			words: [
				{ readers: ['work-alone'], text: 'If a Client asks you to delete what you hold, press **Edit** and go to **Erase data**.' },
				{ readers: ['run-a-team'], text: 'If a Client asks you to delete what you hold, an Owner can press **Edit** and go to **Erase data**. An Admin can\'t.' },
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
	next: [{ to: 'a-clients-care' }, { to: 'clients' }, { to: 'contracts' }]
} satisfies HelpSection;
