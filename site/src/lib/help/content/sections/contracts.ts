import type { HelpSection } from '../../section.js';

export default {
	page: 'contracts',
	purpose: [
		{ readers: ['work-alone'], text: "See who has signed and who hasn't, and send a reminder when it's been a while." },
		{ readers: ['run-a-team'], text: "See who has signed and who hasn't, and answer a Doula who asks you to void a Contract." },
		{ readers: ['on-a-team'], text: "See who has signed and who hasn't, for every Client at your Practice." },
		{ readers: ['contractor'], text: "See who has signed and who hasn't, for the Clients you're on." }
	],
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: 'Contracts for a doula who works alone. Not signed has Aisha Rahman, waiting 9 days. Signed has Miriam Lindholm, Simone Achterberg and Elena Marchetti. Each has a price. The Contract for Aisha is open beside the list.'
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: 'Contracts for someone who runs a team. At the top, 3 to decide: Quinn Bishop, Jamie Dunmore and Imani Brooks, each with the Doula who asked. Not signed is below. The request about Quinn is open beside the list.'
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: 'Contracts for a doula on a team. You is checked. Not signed has Grace Whitfield, sent today, $1,500.00. The Contract for Grace is open beside the list, and its button says Remind again Mar 3.'
		},
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: 'Contracts for a contractor. Not signed has Reese Bishop, waiting 41 days. Signed has Morgan Grier. There are no prices. The Contract for Reese is open beside the list.'
		}
	],
	parts: [
		{
			key: 'to-decide',
			readers: ['run-a-team'],
			heading: 'To decide',
			words: [
				'Only an Owner or an Admin can void a Contract, so a Doula who needs one voided asks you. You get an email, and the request goes to the top of the list with the reason.',
				'Press **Void this Contract**, or **Decline** and say why. The Doula gets an email with your answer.'
			],
			pictures: [
				{
					name: 'to-decide',
					alt: 'Quinn Bishop, Void requested. Asked by Rowan Petrosyan, Doula, 11 days ago: "This Contract was made for the wrong Quinn by mistake. Please void it." The buttons are Void this Contract and Decline.'
				}
			]
		},
		{
			key: 'where-each-one-is',
			heading: 'Not signed, and signed',
			words: [
				"**Not signed** has the drafts still to be sent, and the ones a Client hasn't signed yet. Once one is sent, you see how long it's been waiting. Any that were voided are at the bottom, under **Voided**.",
				{ readers: ['work-alone'], text: 'When a Client signs a Contract you sent, you get an email. It moves down to **Signed**, and then you can send an [Invoice](invoices#send-an-invoice).' },
				{
					readers: ['run-a-team', 'on-a-team'],
					text: 'When a Client signs, the person who sent the Contract gets an email. If that person has left, every Owner and Admin gets it instead. The Contract moves down to **Signed**, and then you can send an [Invoice](invoices#send-an-invoice).'
				},
				{ readers: ['contractor'], text: 'When a Client signs a Contract you sent, you get an email. It moves down to **Signed**.' },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Press a name to open it. A signed one has **Download signed PDF**, if you need a copy.' },
				{ readers: ['work-alone', 'run-a-team'], text: 'To get the whole list as a spreadsheet, press **Download CSV**.' },
				{ readers: ['run-a-team'], text: "To see only one Doula's Clients, press **Any Doula** and pick a name. In a small team, each Doula has a box to press instead." },
				{ readers: ['on-a-team'], text: "The menu opens this screen on your own Clients. To see everyone's, press **You** to turn it off." }
			],
			notes: [
				{
					readers: ['contractor'],
					question: 'No price, and no PDF?',
					answer: "What a Client pays is between that Client and your Practice, so you don't see it. Your own fee is on the Client's care."
				},
				{
					readers: ['on-a-team'],
					question: 'No **Download CSV** button?',
					answer: 'Only an Owner or an Admin can download the list as a spreadsheet.'
				}
			]
		},
		{
			key: 'send-a-reminder',
			heading: 'Send a reminder',
			// The Owner's list opens on a request to void, which has no reminder to send.
			isOnScreen: false,
			words: [
				'If someone has had a Contract for a while, open it and press **Send a reminder**. The Client gets another email with the link.',
				'You can send one a day. After that, the button has the day you can send the next one.'
			],
			notes: [
				{
					question: 'No reminder button?',
					answer: "The line under the Contract says why. If the Client hasn't set up a sign-in yet, [send an invitation](a-clients-page#invite-the-client) first."
				}
			]
		},
		{
			key: 'send-a-contract',
			heading: 'Send a Contract',
			isOnScreen: false,
			words: [
				{ readers: ['work-alone', 'run-a-team'], text: "You do this on [A Client's care](a-clients-care). It uses the words in [Settings](settings/contract-template) on the day you make it. Changing them later doesn't change this one." },
				{ readers: ['on-a-team', 'contractor'], text: "You do this on [A Client's care](a-clients-care). It uses the words your Practice has in [Settings](settings/contract-template) on the day you make it." }
			],
			steps: [
				"Open the Client's care and find **Contract**.",
				'Press **Make a Contract**. If it asks how this care is sold, or for the hours, answer and press it again.',
				'If it asks for anything else, fill it in and press **Save Contract**.',
				'If you see **Invite to sign in**, press it. The Client has to be able to sign in to read the Contract.',
				{ readers: ['work-alone', 'run-a-team'], text: 'Press **Read the Contract text** and check it over. To fix something, such as the price, press **Change the Draft Contract**.' },
				{ readers: ['on-a-team'], text: 'Press **Read the Contract text** and check it over.' },
				{ readers: ['contractor'], text: 'Press **Read the Client’s Contract text** and check it over.' },
				'Press **Send Contract**.'
			],
			pictures: [
				{
					name: 'draft',
					readers: ['run-a-team', 'on-a-team'],
					alt: 'A draft Contract, made March 1 by Renata Alvarez, not sent yet, price $950.00. The buttons are Send Contract, Change the Draft Contract and Read the Contract text.'
				},
				{
					name: 'sent-work-alone',
					readers: ['work-alone'],
					alt: 'A Contract sent February 21 by Maya Okonkwo, not opened yet, waiting for Aisha to sign. The price is $1,800.00. The buttons are Send a reminder and Read the Contract text.'
				},
				{
					name: 'sent-contractor',
					readers: ['contractor'],
					alt: "The Client's Contract, sent January 20 by Renata Alvarez, opened January 20, waiting for Reese to sign. The buttons are Send a reminder and Read the Client's Contract text."
				}
			],
			notes: [
				{
					question: "Can't make one yet?",
					answer: [
						{ readers: ['work-alone', 'run-a-team'], text: 'You need a rate for that kind of care first, birth or postpartum. Set it in [Settings](settings/rates).' },
						{ readers: ['on-a-team', 'contractor'], text: 'Your Practice needs a rate for that kind of care first. An Owner or an Admin can set it.' }
					]
				},
				{ readers: ['on-a-team'], question: 'Is the price wrong?', answer: 'Only an Owner or an Admin can change it. Ask before you send the Contract.' },
				{
					question: 'Did you send it with a mistake?',
					answer: [
						{
							readers: ['work-alone', 'run-a-team'],
							text: "You can take it back until the Client signs. On the Client's care, press **Take this Contract back**. It turns into a draft again, so you can fix it and send it. The Client gets an email that you took it back."
						},
						{
							readers: ['on-a-team', 'contractor'],
							text: 'An Owner or an Admin can take it back until the Client signs, so ask one of them. It turns into a draft again, and can be fixed and sent. The Client gets an email about it.'
						}
					]
				}
			]
		},
		{
			key: 'add-care-to-a-contract',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Add care to a signed Contract',
			isOnScreen: false,
			words: "Does the Client want more, like extra visits after the birth? Add it to the Contract that's signed. It doesn't use another [Credit](settings/credits). You can do this until a year after the birth.",
			steps: [
				"Open the [Client's page](a-clients-page) and press **Contract**.",
				'Press **Add postpartum care**.',
				"If it asks how this care is sold, choose **One price** or **By the hour**. Then say what you're adding and the price, or enter the hours.",
				'Send it. The Client gets an email, and has to sign before the price changes.'
			],
			notes: [
				{
					question: 'Was the whole Contract sold by the hour?',
					answer: 'Then the button is under **Visits** instead. Go to **Hours** and press **Add hours**.'
				},
				{
					question: 'No button?',
					answer: 'Once the Client has signed for one addition, it says **Add more care** or **Add more hours**. If something you sent is still waiting for the Client, you can press **Withdraw** on it. If the care has ended, press **Reopen care** first.'
				}
			]
		},
		{
			key: 'void-a-contract',
			heading: [
				{ readers: ['work-alone', 'run-a-team'], text: 'Void a Contract' },
				{ readers: ['on-a-team', 'contractor'], text: 'Ask to void a Contract' }
			],
			isOnScreen: false,
			words: [
				{ readers: ['work-alone', 'run-a-team'], text: 'Void a signed Contract when it was the wrong one, or the care has changed. It ends for good, and you can make a new one.' },
				{
					readers: ['on-a-team', 'contractor'],
					text: 'Ask for this when a signed Contract is the wrong one, or the care has changed. It ends for good, and you can make a new one.'
				},
				{
					readers: ['work-alone', 'run-a-team'],
					text: 'Press **Open record**, then **Void this Contract**. If the Client has unpaid Invoices, you choose which ones to void too. Any you leave are still owed.'
				},
				{
					readers: ['on-a-team', 'contractor'],
					text: 'Only an Owner or an Admin can do it. Press **Open record**, then **Ask an Owner or Admin to void this Contract**, and give the reason. You get an email with the answer.'
				}
			],
			pictures: [
				{
					name: 'ask',
					readers: ['on-a-team', 'contractor'],
					alt: 'Ask to void this Contract. It says what voiding does, and has a box for the reason, up to 120 characters. The button is Send request.'
				}
			],
			notes: [
				{
					question: 'Does the Client only want more care?',
					answer: [
						{ readers: ['work-alone', 'run-a-team'], text: 'Keep the Contract, and [add to it](contracts#add-care-to-a-contract).' },
						{ readers: ['on-a-team', 'contractor'], text: 'Keep the Contract. An Owner or an Admin can add more care to it, and the Client signs for that.' }
					]
				}
			]
		}
	],
	related: [{ to: 'a-clients-care' }, { to: 'invoices', readers: ['work-alone', 'run-a-team', 'on-a-team'] }, { to: 'settings', readers: ['work-alone', 'run-a-team'] }]
} satisfies HelpSection;
