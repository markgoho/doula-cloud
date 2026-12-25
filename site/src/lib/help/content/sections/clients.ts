import type { HelpSection } from '../../section.js';

export default {
	page: 'clients',
	isFinished: true,
	purpose: [
		{ readers: ['work-alone'], text: "See everyone in your care, soonest due first, and what's waiting on you." },
		{ readers: ['run-a-team', 'on-a-team'], text: "See every Client of the Practice, the Doulas on each birth, and what's waiting on someone." },
		{ readers: ['contractor'], text: "See the Clients you're on, soonest due first, and what's waiting on someone." }
	],
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: 'Clients for a doula who works alone. Five Clients: Elena Marchetti under On call now, three under Due later, and Miriam Lindholm under Ongoing care, 4 weeks postpartum.'
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: 'Clients for someone who runs a team. A search box, then Current, Needs you, No work yet and Past, then 56 Clients. Under On call now are five, each with a due date and at least one Doula.'
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: 'Clients for a doula on a team, with You chosen in the menu of Doulas. Under On call now is Millie Boyd. Under Due later are Tessa Moreau and Grace Whitfield.'
		},
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: 'Clients for a contractor. Two Clients: Morgan Grier under On call now, and Reese Bishop under Due later. Each card has a due date, your fee, the next Visit and the Doulas.'
		}
	],
	parts: [
		{
			key: 'find-a-client',
			heading: 'Find a Client',
			words: [
				{
					readers: ['on-a-team'],
					text: "The list opens on your own Clients. To see everyone's, press the menu that says **You** and pick **Any Doula**."
				},
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: '**Current** is everyone in care now. People you\'ve added with no care started are under **No work yet**, and once care has ended they\'re under **Past**.' },
				{ readers: ['contractor'], text: "**Current** is every Client you're on now." },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'To see only the Clients with something waiting, press **Needs you**. It could be a message with no answer, an unsigned Contract or an overdue Invoice.' },
				{ readers: ['contractor'], text: 'To see only the ones with something waiting, press **Needs you**. It could be a message with no answer or an unsigned Contract.' },
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					text: "You can also check **Owes money** or **No Contract**, or choose a month from **Due any time**. On a phone, they're all behind **Filters**."
				},
				{ readers: ['run-a-team'], text: "To see one Doula's Clients, press **Any Doula** and pick a name." },
				'With more than 10 Clients on the list, you get a search box too. Type any part of a name.'
			],
			notes: [
				{
					readers: ['contractor'],
					question: 'Is a Client missing?',
					answer:
						"You see only the Clients you're on, so the Practice may have more. When your work with a Client ends, that Client leaves your list. What you're paid stays on [Offers](offers#your-work)."
				},
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: "Can't find someone?",
					answer: 'The Client may be on another list. Search for the name, and if other lists have a match, a link above the cards shows it.'
				}
			]
		},
		{
			key: 'the-cards',
			heading: 'What a card tells you',
			words: [
				{ readers: ['work-alone'], text: "Each card has the due date, the next Visit and what's owed. A line in orange or red is something waiting on you." },
				{ readers: ['run-a-team', 'on-a-team'], text: "Each card has the due date, the next Visit, what's owed and the Doulas. A line in orange or red is something waiting on someone." },
				{ readers: ['contractor'], text: 'Each card has the due date, your fee, the next Visit and the Doulas. A line in orange is something waiting on someone.' },
				'Births close to the due date come first, under **On call now**. The rest are under **Due later**, and after the birth a Client moves to **Ongoing care**.',
				"Press a card to open that [Client's page](a-clients-page)."
			],
			pictures: [
				{
					name: 'cards-work-alone',
					readers: ['work-alone'],
					alt: 'Due later. Simone Achterberg, 31 weeks, due April 29, with a Visit March 11 and $1,200 owed. Aisha Rahman, 23 weeks, due June 27, with a Visit March 18 and Contract unsigned.'
				},
				{
					name: 'cards-run-a-team',
					readers: ['run-a-team'],
					alt: 'On call now. Casey Estrada, 39 weeks, due March 3. Quinn Estrada, 39 weeks, due March 4, with $1,000 that is 62 days overdue. The Doula for both is Rowan Petrosyan.'
				},
				{
					name: 'cards-on-a-team',
					readers: ['on-a-team'],
					alt: 'On call now. Millie Boyd, 37 weeks, due March 22, with a Visit March 5 at 11 AM, $750 owed and a new message. The Doulas are You and Bethany Kroll.'
				},
				{
					name: 'cards-contractor',
					readers: ['contractor'],
					alt: 'Morgan Grier, due March 20, your fee $450, next Visit March 6. Reese Bishop, due July 28, your fee $450, next Visit March 7, Contract unsigned.'
				}
			]
		},
		{
			key: 'add-a-client',
			readers: ['work-alone', 'run-a-team', 'on-a-team'],
			heading: 'Add a Client',
			words: 'You need only a given name to begin. The rest can wait until you have it.',
			steps: [
				'Press **Add a Client**.',
				'Enter the name, and an email address and phone number if you have them.',
				'Press **Save and continue**. If the details match a Client you already have, choose which record to use.',
				{ readers: ['work-alone', 'run-a-team'], text: "Choose birth or postpartum, enter the due date, and press **Start new work**. That's when the Client's care begins." },
				{ readers: ['on-a-team'], text: 'Choose birth or postpartum, enter the due date, and press **Ask to start new work**.' }
			],
			pictures: [
				{ name: 'add', alt: 'It asks for a given name, a family name, a preferred name, an email address and a phone number. All but the given name are optional. The button is Save and continue.' }
			],
			notes: [
				{
					question: 'No care to start yet?',
					answer: [
						{ readers: ['work-alone', 'run-a-team'], text: "Stop once the name is saved. The Client waits under **No work yet**, and it doesn't use a [Credit](settings#credits)." },
						{ readers: ['on-a-team'], text: 'Stop once the name is saved. The Client waits under **No work yet** until you ask.' }
					]
				}
			]
		},
		{
			key: 'requests',
			heading: 'Requests',
			isOnScreen: false,
			words: [
				{
					readers: ['work-alone', 'run-a-team'],
					text: 'When someone fills in your [request form](settings#request-link), it waits on your [Overview](overview#needs-you), and you get an email. Press **Add as a Client** to start a record from it.'
				},
				{
					readers: ['work-alone', 'run-a-team'],
					text: "Once you've written back, press **Mark as replied** so you know. If it's not for you, press **Dismiss** and it's deleted. Anything still there after 90 days is deleted too."
				},
				{
					readers: ['run-a-team'],
					text: "You'll also get an email when a Doula asks to start care with a Client. It waits on your [Overview](overview#needs-you) and on the Client's page until you or another Owner or Admin approves it. Approving it uses 1 [Credit](settings#credits)."
				},
				{
					readers: ['on-a-team'],
					text: "You add the Client, and an Owner or an Admin says yes before the care begins. Each of them gets an email when you ask. Until then, the Client's page says **Waiting for approval**."
				},
				{ readers: ['on-a-team'], text: "New families who fill in the Practice's request form go to the Owners and Admins, so you won't see those." },
				{ readers: ['contractor'], text: "New work comes to you as an Offer, so there's no **Add a Client** button here. When the Practice sends you one, it's on [Offers](offers#to-answer). Once the work is yours, the Client is on this list." }
			]
		},
		{
			key: 'download-the-list',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Download the list',
			words: "**Download CSV** gives you the Clients you're looking at as a spreadsheet. If you've chosen a filter, you get only those.",
			notes: [
				{
					question: 'Does it ask for two-factor authentication?',
					answer: "The list holds your Clients' private details, so you have to turn that on first. It's on [your account](your-account#two-factor)."
				}
			]
		}
	],
	next: [{ to: 'a-clients-page' }, { to: 'a-clients-care' }, { to: 'on-call' }]
} satisfies HelpSection;
