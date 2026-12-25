import type { HelpSection } from '../../section.js';

export default {
	page: 'settings',
	purpose: [
		{ readers: ['work-alone'], text: 'Set up how your Practice looks to Clients, what you ask them, and how you get paid.' },
		{ readers: ['run-a-team'], text: 'Set up how your Practice looks to Clients, what your team asks them, and how you get paid.' },
		{ readers: ['on-a-team', 'contractor'], text: 'Read the questions and the Contract your Practice uses, and look back at what has been done.' }
	],
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: 'Settings for a doula who works alone. The settings are in a list, in groups: Practice, Care, Getting paid, Insurance, Security and DoulaCloud account. Practice name is open beside it.'
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: 'Settings for an Owner with a team. The settings are in a list, in groups: Practice, Care, Getting paid, Insurance, Security and DoulaCloud account. Practice name is open beside it.'
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: 'Settings for a doula on a team. The list has Care Plan, Birth Plan, Contract and Activity. The Care Plan is open beside it, with nothing to change.'
		},
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: 'Settings for a contractor. The list has Care Plan, Birth Plan, Contract and Activity. The Care Plan is open beside it, with nothing to change.'
		}
	],
	parts: [
		{
			key: 'change-a-setting',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Change a setting',
			words: [
				'Press a setting to open it. Under most names, you can see what it is set to now.',
				'Most changes wait until you press **Save**. If you leave before that, the app asks first.',
				'On a phone, the list fills the screen. **All settings** takes you back to it.'
			],
			notes: [
				{
					readers: ['run-a-team'],
					question: 'Is a setting missing?',
					answer:
						"Only an Owner sees **Two-factor authentication**, **Download your data** and **Delete this Practice**. An Admin's list doesn't have them."
				}
			]
		},
		{
			key: 'name',
			readers: ['work-alone', 'run-a-team'],
			group: 'Practice',
			heading: 'Practice name',
			words: [
				"This is the name Clients see on the portal, on your page and on new Contracts. A Contract you haven't sent yet gets the new name too.",
				"A Contract you've sent keeps the old one. So does the web address of your page. To change the name on card statements, go to Stripe."
			]
		},
		{
			key: 'website',
			readers: ['work-alone', 'run-a-team'],
			group: 'Practice',
			heading: 'Website',
			isOnScreen: false,
			words: [
				"Stripe won't let you take card payments until it can see you online. A website of your own is fine, and so is a social profile.",
				"If you don't have one, DoulaCloud can make you a page:"
			],
			steps: [
				'Choose **Publish a page for me**, then press **Continue**.',
				'Say what you offer, and what happens if a Client cancels.',
				'Read the page over, then press **Publish page**.'
			],
			pictures: [
				{ name: 'website', alt: 'How will Clients and Stripe find you online? Publish a page for me is chosen. The button is Continue.' }
			],
			notes: [
				{
					question: 'What will be on the page?',
					answer: [
						{ readers: ['work-alone'], text: 'Your Practice name, your own name and email address, and what you wrote. Anyone can read it. It can take a few minutes to show up.' },
						{ readers: ['run-a-team'], text: "Your Practice name, an Owner's name and email address, and what you wrote. Anyone can read it. It can take a few minutes to show up." }
					]
				}
			]
		},
		{
			key: 'request-link',
			readers: ['work-alone', 'run-a-team'],
			group: 'Practice',
			heading: 'Request link',
			isOnScreen: false,
			words: [
				'This is a page where someone new can ask you to get in touch. Turn it on, and you get a link for your website or your Instagram bio.',
				{ readers: ['work-alone'], text: 'New requests show up on your [Overview](overview#needs-you), and you get an email.' },
				{ readers: ['run-a-team'], text: 'New requests show up on [Overview](overview#needs-you) for each Owner and Admin, who get an email too.' },
				'When you turn it off, the page comes down.'
			],
			notes: [
				{
					question: 'Does the link not work yet?',
					answer: 'A new page takes a few minutes. Press **Check again** to see if it is up.'
				},
				{
					question: 'More requests than emails?',
					answer: 'You get one email an hour at most, so look at [Overview](overview#needs-you) for the rest. A request is deleted after 90 days.'
				}
			]
		},
		{
			key: 'timezone',
			readers: ['work-alone', 'run-a-team'],
			group: 'Practice',
			heading: 'Timezone',
			isOnScreen: false,
			words: [
				'This decides which day a Visit falls on. If you move, change it here.',
				"It counts for Visits you've already had, too. One close to midnight can land on another day."
			]
		},
		{
			key: 'client-fields',
			readers: ['work-alone', 'run-a-team'],
			group: 'Care',
			heading: 'Practice questions',
			words: [
				{ readers: ['work-alone'], text: 'These are things you want to know about every Client, such as where the birth is planned. You fill in the answers, and Clients never see them.' },
				{ readers: ['run-a-team'], text: 'These are things you want to know about every Client, such as where the birth is planned. Your team fills in the answers, and Clients never see them.' }
			],
			steps: [
				'Press **Add a question**.',
				'Type the question, and choose the kind of answer.',
				'If the answer is picked from a list, type the choices under **Answers to choose from**, one on each line.',
				'Press **Save question**.'
			],
			pictures: [
				{ name: 'questions', readers: ['run-a-team'], alt: 'Practice questions, with an Add a question button. Under Birth setting: Planned birth setting, Care provider, and Who will be at the birth.' },
				{ name: 'add-a-question', alt: 'Add a question. The question is How did you find this Practice? The kind of answer is Choose one, with a box for the answers to choose from. The button is Save question.' }
			],
			notes: [
				{
					question: 'Want to change a question?',
					answer: 'Press it. You can change the words and its **Place in the list**, but not the kind of answer. If you need another kind, add a new question.'
				},
				{
					question: 'Done with a question?',
					answer: {
						text: 'Press it, then press **Archive question**. The answers you have are kept. To ask it again, press **Collect again**.',
						builtLabels: { 'Archive question': 'the word Archive, then the word question, in the drawer that edits one' }
					}
				}
			]
		},
		{
			key: 'care-plan',
			group: 'Care',
			heading: 'Care Plan',
			isOnScreen: false,
			words: [
				"A Care Plan is notes on how you'll support a Client. The Client doesn't see it.",
				{ readers: ['work-alone', 'run-a-team'], text: 'Here you choose the questions on every new one. Press **Add a question** to add one, or press a question to change it.' },
				{ readers: ['on-a-team', 'contractor'], text: "Here you can read the questions on every new one. To fill one in, go to [the Client's care](a-clients-care#care-plan)." }
			],
			pictures: [
				{ name: 'care-plan-on-a-team', readers: ['on-a-team'], alt: "Care Plan, set by Lantern Street Doulas. Clients don't see it. The first questions are Earlier births and how they went, and Health and this pregnancy." },
				{ name: 'care-plan-contractor', readers: ['contractor'], alt: "Care Plan, set by Lantern Street Doulas. Clients don't see it. The first questions are Earlier births and how they went, and Health and this pregnancy." }
			],
			notes: [
				{
					readers: ['work-alone', 'run-a-team'],
					question: 'Already filled one in?',
					answer: 'It keeps the questions it has. A change here is for the next one you start.'
				},
				{
					readers: ['work-alone', 'run-a-team'],
					question: 'Done with a question?',
					answer: {
						text: "Press it, then press **Remove question**. New Care Plans won't ask it.",
						builtLabels: { 'Remove question': 'the word Remove, then the word question, in the drawer that edits one' }
					}
				},
				{
					readers: ['on-a-team', 'contractor'],
					question: 'Want to change a question?',
					answer: 'Only an Owner or an Admin can. Tell one of them what you would like to ask.'
				},
				{
					readers: ['on-a-team', 'contractor'],
					question: 'Where are the other settings?',
					answer: 'An Owner or an Admin looks after those, so your list is short. For your own name and password, go to [Your account](your-account).'
				}
			]
		},
		{
			key: 'birth-plan',
			group: 'Care',
			heading: 'Birth Plan',
			isOnScreen: false,
			words: [
				'A Birth Plan is what a Client wants for the birth. The Client can read it in the portal, and print it.',
				{ readers: ['work-alone', 'run-a-team'], text: "Choose the questions here, the same way as for the [Care Plan](settings#care-plan). One you've already filled in keeps the questions it has." },
				{ readers: ['on-a-team', 'contractor'], text: 'Here you can read the questions your Practice asks.' }
			]
		},
		{
			key: 'contract-template',
			group: 'Care',
			heading: 'Contract',
			isOnScreen: false,
			words: [
				{ readers: ['work-alone', 'run-a-team'], text: 'These are the terms every new Contract starts from. You write them once.' },
				{ readers: ['work-alone', 'run-a-team'], text: 'The first time, pick the care you offer and press **Continue**. Check what you want it to cover, press **Continue** again and enter your numbers. Then press **Make my Contract**.' },
				{ readers: ['work-alone', 'run-a-team'], text: 'After that, press a part to change its words, or drag it to move it. Press **Save** when it reads the way you want.' },
				{ readers: ['work-alone', 'run-a-team'], text: 'The shaded words, such as **Client name**, fill themselves in. To see what a Client will see, press **Read as a Client**.' },
				{ readers: ['on-a-team', 'contractor'], text: 'These are the terms every new Contract starts from. The shaded words, such as **Client name**, are filled in for each Client.' },
				{ readers: ['on-a-team', 'contractor'], text: 'Only an Owner or an Admin can change them.' }
			],
			pictures: [
				{ name: 'contract-start', readers: ['work-alone', 'run-a-team'], alt: 'What should your Contract cover? The list starts with What’s included, Paying, Shifts, Changing a shift and Hours not used, each with the words it adds. All five are checked.' },
				{ name: 'contract-edit', readers: ['work-alone', 'run-a-team'], alt: 'Contract, with Write and Read as a Client at the top. Below are Opening, What’s included, Dates of care, Price and Signing, then Add a section.' },
				{ name: 'contract-terms-on-a-team', readers: ['on-a-team'], alt: 'Contract, set by Lantern Street Doulas. The words Practice name, Client name, Scope of service and the dates are shaded.' },
				{ name: 'contract-terms-contractor', readers: ['contractor'], alt: 'Contract, set by Lantern Street Doulas. The words Practice name, Client name, Scope of service and the dates are shaded.' }
			],
			notes: [
				{
					question: 'Does an older Contract say something else?',
					answer: "A change here is only for Contracts written after it. The ones already written keep the words they have, even if they haven't been sent."
				}
			]
		},
		{
			key: 'on-call',
			readers: ['work-alone', 'run-a-team'],
			group: 'Care',
			heading: 'On-call rule',
			isOnScreen: false,
			words: 'This decides when on call starts and ends for a birth. [On call](on-call#on-call-rule) goes through it.'
		},
		{
			key: 'urgent-calls',
			readers: ['work-alone', 'run-a-team'],
			group: 'Care',
			heading: 'Urgent calls',
			isOnScreen: false,
			words: [
				"Give Clients a number for when a message can't wait, and say when to call it. Labor starting is one good time.",
				'Clients see it on the first page of the portal, and beside their Messages. If you leave it empty, no number is shown.'
			]
		},
		{
			key: 'payments',
			readers: ['work-alone', 'run-a-team'],
			group: 'Getting paid',
			heading: 'Stripe and invoices',
			words: [
				'To take cards and bank payments, you connect to Stripe. Stripe is the company that moves the money to your bank.',
				{ readers: ['work-alone'], text: 'It takes about 15 minutes. Have your phone and your bank details with you, and set up your [Website](settings#website) first.' },
				{ readers: ['run-a-team'], text: 'It takes about 15 minutes. The Owner who does it needs a phone and the bank details. Set up your [Website](settings#website) first.' },
				'Press **Connect Stripe** to start. When the status is **Taking payments**, Clients can pay you online.',
				'You can also change how long a Client has to pay. It starts at 30 days, and a change is only for new Invoices.',
				{ readers: ['run-a-team'], text: 'Only an Owner can connect Stripe, or change how Clients pay.' }
			],
			pictures: [
				{ name: 'payments', alt: 'Stripe and invoices. How Clients pay: Card or bank, through Stripe. Payment terms: due 30 days after an Invoice is raised. Stripe status: Taking payments.' }
			],
			notes: [
				{
					question: 'Paid by cash or check?',
					answer: [
						{ readers: ['work-alone'], text: 'You can do that without Stripe. When you make your first [Invoice](invoices#send-an-invoice), the app asks how Clients pay. Choose **By hand**, and [record each payment](invoices#record-a-payment) in the app as it comes. You can change it here later.' },
						{ readers: ['run-a-team'], text: 'You can do that without Stripe. When you make your first [Invoice](invoices#send-an-invoice), the app asks how Clients pay. Choose **By hand**, and [record each payment](invoices#record-a-payment) in the app as it comes. An Owner can change it here later.' }
					]
				},
				{
					question: 'When does the first money come?',
					answer: "Stripe often holds the first payment for 7 to 14 days. After that it's faster."
				},
				{
					readers: ['run-a-team'],
					question: 'Are you an Admin?',
					answer: "If Stripe isn't connected, press **Email the Practice Owners** to ask for it. You can do that once a week."
				},
				{
					readers: ['work-alone'],
					question: 'Does Stripe need something?',
					answer: 'You get an email, and the status here says so.'
				},
				{
					readers: ['run-a-team'],
					question: 'Does Stripe need something?',
					answer: 'Every Owner gets an email, and the status here says so.'
				}
			]
		},
		{
			key: 'rates',
			readers: ['work-alone', 'run-a-team'],
			group: 'Getting paid',
			heading: 'Rates',
			isOnScreen: false,
			words: [
				'This is what you charge for a birth, and for postpartum care on its own. The price on each new [Contract](contracts#send-a-contract) comes from here.',
				'Postpartum care can be one price or by the hour. If some hours come with a birth, say how many.',
				{ readers: ['run-a-team'], text: "Contractors can't see your rates." }
			],
			pictures: [
				{ name: 'rates', alt: 'Rates. Birth rate, then the postpartum hours included with a birth, then postpartum care on its own: One price or By the hour. The button is Save.' }
			],
			notes: [
				{
					question: 'What about Contracts you have now?',
					answer: "A signed one keeps its price. One that isn't signed yet moves to the new rate, unless you typed its price yourself."
				}
			]
		},
		{
			key: 'billing-details',
			readers: ['work-alone', 'run-a-team'],
			group: 'Insurance',
			heading: 'Billing details',
			words: [
				'Your receipts and Superbills take your name and address from here. A Superbill is a receipt a Client can send to an insurer to ask for money back.',
				'A Superbill has your **EIN** on it too, which is the tax number of a business. Never put your Social Security number there.'
			],
			notes: [
				{
					question: 'No **Billing NPI**?',
					answer: "That's a number for health care billing. If you never deal with insurance, leave it empty."
				}
			]
		},
		{
			key: 'mfa',
			readers: ['work-alone', 'run-a-team'],
			group: 'Security',
			heading: 'Two-factor authentication for all Staff',
			words: [
				'With this on, a password is not enough to sign in. You need a code from an app on your phone too.',
				{ readers: ['work-alone'], text: 'First, set it up for yourself in [Your account](your-account#two-factor). That may be all you need.' },
				{ readers: ['work-alone'], text: 'If you [add someone](staff#invite) to your Practice later, press **Require it for all Staff** here. Then everyone has to use it.' },
				{ readers: ['run-a-team'], text: 'First, set it up for yourself in [Your account](your-account#two-factor). Then press **Require it for all Staff** here.' },
				{ readers: ['run-a-team'], text: "Anyone who doesn't have it yet has to set it up before opening your Practice again." },
				{ readers: ['run-a-team'], text: 'Only an Owner can turn this on or off.' }
			],
			pictures: [
				{ name: 'two-factor-work-alone', readers: ['work-alone'], alt: 'Two-factor authentication for all Staff. The status is Off. The button is Require it for all Staff.' },
				{ name: 'two-factor-run-a-team', readers: ['run-a-team'], alt: 'Two-factor authentication for all Staff. The status is Off, and 15 Staff are without it. A notice says you need it yourself first, with a link to set it up.' }
			]
		},
		{
			key: 'blocked-addresses',
			readers: ['work-alone', 'run-a-team'],
			group: 'Security',
			heading: 'Blocked email addresses',
			isOnScreen: false,
			words: [
				'If an email comes back, or someone marks one as spam, DoulaCloud stops sending to that address. You can see each one here, and why it stopped.',
				'Check the address with the person. When it works again, press **Unblock**.'
			],
			pictures: [
				{ name: 'blocked', alt: "Why it stopped: The email couldn't be delivered. Blocked since March 2, 2027. The button is Unblock." }
			],
			notes: [
				{
					question: 'No **Unblock** button?',
					answer: "That person marked an email as spam, so the block can't be lifted. Ask for another address."
				}
			]
		},
		{
			key: 'credits',
			readers: ['work-alone', 'run-a-team'],
			group: 'DoulaCloud account',
			heading: 'Credits',
			words: [
				'A Credit pays for DoulaCloud. You use one for each birth, or for postpartum care on its own, when [you add care](a-clients-page#add-care).',
				'Press **Buy Credits** to get more. You pay on a Stripe page, and Credits never expire. The [pricing page](/pricing) has the price.',
				'**History** shows each Credit you bought or used, and which Client it was for.'
			],
			pictures: [
				{ name: 'credits', alt: 'History. Five lines say Care added, each with a Client and one Credit used. Below are a Purchase of 5 and 3 Welcome credits.' }
			],
			notes: [
				{
					question: 'Out of Credits?',
					answer: "Work you've started goes on as before. You need a Credit to start the next one."
				}
			]
		},
		{
			key: 'activity',
			group: 'DoulaCloud account',
			heading: 'Activity',
			isOnScreen: false,
			words: [
				{ readers: ['work-alone', 'run-a-team'], text: 'This is a list of what was done in your Practice, who did it and when. The newest is first.' },
				{ readers: ['on-a-team'], text: "This is a list of what was done for your Practice's Clients, who did it and when. The newest is first." },
				{ readers: ['contractor'], text: "This is a list of what was done for the Clients you're with, who did it and when. The newest is first." },
				'Press an underlined title to open what it is about. The buttons at the top show one kind at a time, such as **Care** or **Money**.',
				{ readers: ['run-a-team'], text: 'To see what one person did, press **Anyone** and pick a name.' }
			],
			pictures: [
				{ name: 'activity-work-alone', readers: ['work-alone'], alt: 'Activity, with buttons for All, Care, Money and Practice. Under Today, the first line is Time away added, for Philomena Okafor-Reyes.' },
				{ name: 'activity-run-a-team', readers: ['run-a-team'], alt: 'Activity, with buttons for All, Care, Money, Doulas and Practice, and a menu that says Anyone. Under Today, the first line is Client added, Zuri Rutherford.' },
				{ name: 'activity-on-a-team', readers: ['on-a-team'], alt: 'Activity, with buttons for All, Care, Money and Doulas. Under Today, the first line is Client added, Zuri Rutherford, by Renata Alvarez.' },
				{ name: 'activity-contractor', readers: ['contractor'], alt: 'Activity, with buttons for All, Care, Money and Doulas. Under Saturday is Visit added, Morgan Grier, February 27 at 9:30 AM, by Renata Alvarez.' }
			],
			notes: [
				{
					readers: ['on-a-team'],
					question: 'Looking for a change to a setting?',
					answer: 'Changes to settings and to your team show up only for an Owner or an Admin.'
				},
				{
					readers: ['contractor'],
					question: 'Is something missing?',
					answer: "You don't see prices, Invoices or changes to settings. An Owner or an Admin does."
				}
			]
		},
		{
			key: 'export',
			readers: ['work-alone', 'run-a-team'],
			group: 'DoulaCloud account',
			heading: 'Download your data',
			isOnScreen: false,
			words: [
				'Press **Download** to get a copy of everything in your Practice. It comes as one ZIP file, with spreadsheets, PDFs and pictures inside.',
				'You need two-factor authentication first. You can set it up in [Your account](your-account#two-factor).',
				"The file has your Clients' private details in it, so keep it somewhere safe.",
				{ readers: ['run-a-team'], text: 'Only an Owner can download it.' }
			]
		},
		{
			key: 'delete',
			readers: ['work-alone', 'run-a-team'],
			heading: 'Delete this Practice',
			isOnScreen: false,
			words: [
				'This closes your Practice for good, after 30 days. Before you can start, every Invoice has to be paid or voided, and you need [two-factor authentication](your-account#two-factor).',
				'You also have to [download your data](settings#export). If anything in your Practice changes after that, download it again.',
				{ readers: ['work-alone'], text: "During the 30 days, you can't use the Practice, and Clients can't use the portal. If you change your mind, press **Restore this Practice**." },
				{ readers: ['run-a-team'], text: "During the 30 days, nobody on your team can use the Practice, and Clients can't use the portal. If you change your mind, an Owner can press **Restore this Practice**." },
				"After that, it can't be undone. Your Clients' personal details are erased, and any Credits you have left are gone.",
				'DoulaCloud keeps the rest as it was written, even where it names a Client. That means Visits and their notes, plans, Messages and files, Contracts, Invoices and payments. Nobody at your Practice can open any of it.',
				{ readers: ['run-a-team'], text: 'Only an Owner can delete the Practice or bring it back.' }
			],
			notes: [
				{
					question: 'Lost your download?',
					answer: "You can't get another once the 30 days have started, unless the Practice is restored first."
				},
				{
					question: 'Will you be reminded?',
					answer: [
						{ readers: ['work-alone'], text: 'Yes. You get an email 7 days before the end.' },
						{ readers: ['run-a-team'], text: 'Yes. Every Owner gets an email 7 days before the end.' }
					]
				}
			]
		}
	],
	next: [
		{ to: 'your-account' },
		{ to: 'contracts' },
		{ to: 'staff', readers: ['run-a-team'] },
		{ to: 'invoices', readers: ['work-alone'] },
		{ to: 'a-clients-page', readers: ['on-a-team', 'contractor'] }
	]
} satisfies HelpSection;
