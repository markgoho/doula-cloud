import type { HelpSection } from '../../section.js';

export default {
	page: 'clients',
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
			alt: 'Clients for someone who runs a team. A row of boxes to press, starting with Needs you, then Any Doula and Due any time, then 56 Clients. Under On call now are five, each with a due date and at least one Doula.'
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: 'Clients for a doula on a team, with the box You checked. Under On call now is Millie Boyd. Under Due later are Tessa Moreau and Grace Whitfield.'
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
			words: "Type any part of a name in **Find a Client**. It's at the top of the menu, or above the page on a phone. Press the name to open that [Client's page](a-clients-page). To go straight to the Visits, type “visits” after the name and press the row that says so. It works for the plans, Messages, Contract and Invoices too.",
			notes: [
				{
					readers: ['contractor'],
					question: 'Is a Client missing?',
					answer:
						"You see only the Clients you're on, so the Practice may have more. When your care for a Client ends, that Client leaves your list. What you're paid stays on [Offers](offers#your-work)."
				},
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'Does it say **No Clients match**?',
					answer: 'It looks through every Client, whatever the list shows, so check the spelling. If you never added that person, press **Add a Client** right there.'
				}
			]
		},
		{
			key: 'choose-who-you-see',
			heading: 'Choose who the list shows',
			words: [
				{ readers: ['work-alone'], text: 'The list opens on everyone in care now. Press a box above it to change that, and press it again to go back.' },
				{ readers: ['run-a-team'], text: 'The list opens on everyone in care now, and anyone whose care is waiting for a yes. Press a box above it to change that, and press it again to go back.' },
				{ readers: ['on-a-team'], text: "The list opens on your own Clients in care now, and anyone you've asked to start care with. To see everyone's, press **You** to turn it off." },
				{ readers: ['contractor'], text: "The list has every Client you're on now." },
				{ readers: ['work-alone', 'run-a-team'], text: '**No care yet** has people with no care started. **Past** has the ones whose care has ended.' },
				{ readers: ['on-a-team'], text: '**No care yet** has people with no care started. **Past** has the ones whose care has ended, and with **You** checked, only the ones you were on.' },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'To see only the Clients with something waiting, press **Needs you**. It could be a message with no answer, an unsigned Contract or an overdue Invoice.' },
				{ readers: ['contractor'], text: 'To see only the ones with something waiting, press **Needs you**. It could be a message with no answer or an unsigned Contract.' },
				{ readers: ['run-a-team'], text: "To see one Doula's Clients, press **Any Doula** and pick a name. In a small team, each Doula has a box to press instead." },
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					text: 'You can also press **Owes money** or **No Contract**, or choose a month from **Due any time**.'
				},
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					text: 'On a phone, look behind **Filters** for everything but **Needs you**, **No care yet** and **Past**.'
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
				'Births close to the due date come first, under **On call now**, and later ones are under **Due later**.',
				'**Ongoing care** is for after the birth. Postpartum care on its own is there too, and so is a birth with no due date yet.',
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
				'Press **Save and continue**.',
				{ readers: ['work-alone'], text: 'Choose birth or postpartum, and enter the due date.' },
				{ readers: ['run-a-team'], text: "Choose birth or postpartum, enter the due date, and choose the Doula. If you don't know yet, choose **No Doula**." },
				{ readers: ['on-a-team'], text: "Choose birth or postpartum, enter the due date, and choose yourself as the Doula. If it's for someone else, choose **No Doula**." },
				{ readers: ['work-alone', 'run-a-team'], text: 'Press **Add care**. It uses 1 [Credit](settings/credits).' },
				{ readers: ['on-a-team'], text: 'Press **Ask to add care**.' }
			],
			pictures: [
				{ name: 'add', alt: 'It asks for a given name, a family name, a preferred name, an email address and a phone number. All but the given name are optional. The buttons are Save and continue and Cancel.' }
			],
			notes: [
				{
					question: 'Does it ask **Is this the same person?**',
					answer: "What you typed matches a Client you already have. If it's the same person, choose that name and press **Continue**. If anything you typed is different, you check the changes first. Then you're on that [Client's page](a-clients-page#add-care), and can press **Add care** there."
				},
				{
					question: 'Did you stop partway?',
					answer: 'What you typed is kept as a draft, at the top of this page under **Not saved yet**. Press the name to go on with it, or **Discard**.'
				},
				{
					question: 'No care to start yet?',
					answer: [
						{ readers: ['work-alone', 'run-a-team'], text: "Stop once the name is saved. The Client waits under **No care yet**, and it doesn't use a [Credit](settings/credits)." },
						{ readers: ['on-a-team'], text: 'Stop once the name is saved. The Client waits under **No care yet** until you ask.' }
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
					text: 'When someone fills in your [request form](settings/request-link), it waits on your [Overview](overview#needs-you), and you get an email. Press **Add as a Client** to start a record from it.'
				},
				{
					readers: ['work-alone'],
					text: "Once you've written back, press **Mark as replied**, and the request says when you did."
				},
				{
					readers: ['run-a-team'],
					text: "Once you've written back, press **Mark as replied**. The other Owners and Admins can see that you did."
				},
				{
					readers: ['work-alone', 'run-a-team'],
					text: "If it's not for you, press **Dismiss**, choose why, and press **Dismiss request**. That deletes it. Anything still there after 90 days is deleted too."
				},
				{
					readers: ['run-a-team'],
					text: "You'll also get an email when a Doula asks to start care with a Client. It waits on your [Overview](overview#needs-you) and on the Client's page until you or another Owner or Admin approves it. Approving it uses 1 [Credit](settings/credits)."
				},
				{
					readers: ['on-a-team'],
					text: "You add the Client, and an Owner or an Admin says yes before the care begins. Each of them gets an email when you ask. Until one of them answers, the Client's page says **Waiting for approval**."
				},
				{
					readers: ['on-a-team'],
					text: "You don't get an email with the answer. Look under **Your requests** on your [Overview](overview#your-requests). If it's a no, the Client's page has the reason."
				},
				{ readers: ['on-a-team'], text: "New families who fill in the Practice's request form go to the Owners and Admins, so you won't see those." },
				{ readers: ['contractor'], text: "A new birth comes to you as an Offer, so there's no **Add a Client** button here. When the Practice sends you one, it's on [Offers](offers#to-answer). Once the birth is yours, the Client is on this list." }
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
					answer: "Yes, because the list holds your Clients' private details. You turn it on in [Your account](your-account#two-factor)."
				}
			]
		}
	],
	related: [{ to: 'a-clients-page' }, { to: 'a-clients-care' }, { to: 'on-call' }]
} satisfies HelpSection;
