import type { HelpSection } from '../../section.js';

export default {
	page: 'a-clients-care',
	isFinished: true,
	purpose: 'One birth, or one stretch of postpartum care, from the first Visit to the last.',
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: "Elena Marchetti's care, 37 weeks, due March 21. Care lists Visits, On call, Birth Plan, Care Plan, Birth outcome and Kind of care. Billing is beside it, and Messages and On call are below."
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: "Millie Boyd's care, 37 weeks, due March 22. Care lists Visits, On call, Birth Plan, Care Plan, Birth outcome and Kind of care. Billing and Doulas are beside it, and Messages and On call are below."
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: "Millie Boyd's care, 37 weeks, due March 22. Care lists Visits, On call, Birth Plan, Care Plan, Birth outcome and Kind of care. Billing and Doulas are beside it, and Messages and On call are below."
		},
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: "Morgan Grier's care, 37 weeks, due March 20. Care lists Visits, Hours, On call, Birth Plan, Care Plan, Birth outcome and Kind of care. Billing and Doulas are beside it, and Messages and On call are below."
		}
	],
	parts: [
		{
			key: 'visits',
			heading: 'Visits',
			words: [
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Press **Visits** to see what is coming up and what has been. To add one, press **Add a Visit** and enter the day and time. You can leave both empty until you know.' },
				{ readers: ['contractor'], text: 'Press **Visits** to see what is coming up and what has been. To add one of your own, press **Add a Visit** and enter the day and time. You can leave both empty until you know.' },
				'Each Visit has **Move**, for a new day or time. **Change** is for afterwards: when it started, how long it lasted, where it was, and your notes.',
				"**To go over** is a list for the next Visit. Whatever you don't mark done moves on to the one after.",
				{ readers: ['run-a-team'], text: '**Reassign** gives a Visit to another Doula, who gets an email about it.' }
			],
			pictures: [
				{ name: 'visits-work-alone', readers: ['work-alone'], alt: 'Coming up, with Add a Visit and Add several Visits. One Visit, Saturday, March 6 at 10 AM, has Move, Change and a list called To go over.' },
				{ name: 'visits-run-a-team', readers: ['run-a-team'], alt: 'Coming up, with Add a Visit and Add several Visits. One Visit, Friday, March 5 at 11 AM with Priya Raman, has Move, Change, Reassign and a list called To go over.' },
				{ name: 'visits-on-a-team', readers: ['on-a-team'], alt: 'Coming up, with Add a Visit and Add several Visits. One Visit, Friday, March 5 at 11 AM with Priya Raman, has Move, Change and a list called To go over.' },
				{ name: 'visits-contractor', readers: ['contractor'], alt: 'Coming up, with Add a Visit and Add several Visits. One Visit, Saturday, March 6 at 7:30 AM with Marisol Terrazas, has Move, Change and a list called To go over.' }
			],
			notes: [
				{
					question: 'What does the Client see?',
					answer: "The day, the time and who is coming, once the Client can sign in. The Client never sees your notes or the list. Moving a Visit doesn't send an email, so tell the Client yourself."
				},
				{
					question: 'Did the Client ask for a Visit?',
					answer: [
						{ readers: ['work-alone'], text: 'It shows at the top of **Visits**, and you get an email.' },
						{ readers: ['run-a-team'], text: 'It shows at the top of **Visits**. The Doulas on the birth get an email. If there are none, every Owner and Admin does.' },
						{ readers: ['on-a-team', 'contractor'], text: 'It shows at the top of **Visits**, and every Doula on the birth gets an email.' }
					]
				},
				{
					question: 'What is **Hours**?',
					answer: "It's there when the [Contract](contracts#send-a-contract) is for a number of hours. It counts how long each Visit lasted, and shows what is left."
				},
				{
					readers: ['on-a-team', 'contractor'],
					question: 'Is a Visit for someone else?',
					answer: 'You can add only your own. An Owner or an Admin can add one for another Doula, or give yours to someone else.'
				}
			]
		},
		{
			key: 'birth-plan',
			heading: 'Birth Plan',
			words: [
				"The Birth Plan holds what the Client wants for the birth. Press **Birth Plan**, then **Start the Birth Plan**, and fill it in together. You don't have to answer everything at once.",
				'Later, press **Change the Birth Plan**, and save it when you are done. **Print or save as a PDF** makes a copy for the hospital.',
				"The Client can read it after signing in, and tell you it's been read, but can't change it. **Read** shows if that has happened. After you change the plan, it goes back to not read."
			],
			pictures: [
				{ name: 'birth-plan-work-alone', readers: ['work-alone'], alt: 'A Birth Plan with 3 of 7 questions answered, last changed January 5. Elena has not read it yet. The buttons are Print or save as a PDF and Change the Birth Plan.' },
				{ name: 'birth-plan', readers: ['run-a-team', 'on-a-team', 'contractor'], alt: 'A Birth Plan with 13 of 15 questions answered, last changed February 16. Millie has not read it yet. The buttons are Print or save as a PDF and Change the Birth Plan.' }
			],
			notes: [
				{
					question: 'Want different questions?',
					answer: [
						{ readers: ['work-alone', 'run-a-team'], text: 'You choose them in [Settings](settings#birth-plan).' },
						{ readers: ['on-a-team', 'contractor'], text: 'An Owner or an Admin chooses them, so ask one of them.' }
					]
				},
				{
					question: 'No Birth Plan?',
					answer: "Postpartum care doesn't have one. For a birth, start it before the birth is recorded, because you can't start one after that."
				}
			]
		},
		{
			key: 'care-plan',
			heading: 'Care Plan',
			words: [
				{ readers: ['work-alone'], text: 'The Care Plan is for you, and the Client never sees it. Use it for what you need to know at 3 AM, like how the last birth went.' },
				{ readers: ['run-a-team', 'on-a-team', 'contractor'], text: 'The Care Plan is for Staff, and the Client never sees it. Use it for what a backup needs to know at 3 AM, like how the last birth went.' },
				'Press **Care Plan**, then **Start the Care Plan**. Press **Add** next to a question to answer it, or the pencil to change an answer.'
			],
			pictures: [
				{ name: 'care-plan', alt: 'Part of a Care Plan, called After the birth. Feeding last time has an answer and a pencil. Mood after the last birth, and Help lined up for the first two weeks, each have an Add button.' }
			],
			notes: [
				{
					readers: ['work-alone', 'run-a-team'],
					question: 'Want different questions?',
					answer: 'You choose them in [Settings](settings#care-plan), and they can differ from the Birth Plan.'
				}
			]
		},
		{
			key: 'messages',
			heading: 'Messages',
			words: [
				{ readers: ['work-alone'], text: 'Write to the Client here. The Client reads it after signing in, and answers in the same place.' },
				{ readers: ['run-a-team', 'on-a-team', 'contractor'], text: 'Write to the Client here. Everyone working with this Client reads the same Messages, and so do Owners and Admins.' },
				'The paperclip adds one picture or PDF, up to 10 MB.'
			],
			pictures: [
				{ name: 'messages', readers: ['run-a-team', 'on-a-team', 'contractor'], alt: 'Messages with Millie. One from Renata Alvarez is on the right, and two from Millie are on the left. Below are a paperclip, a box to write in, and Send.' }
			],
			notes: [
				{
					question: "Can't write to the Client?",
					answer: "The Client has to be able to sign in first. You can [send an invite](a-clients-page#invite-the-client) from the Client's page."
				},
				{
					question: 'How do you know when one comes in?',
					answer: [
						{ readers: ['work-alone', 'on-a-team', 'contractor'], text: "Your phone or browser tells you, if you turned that on in [your account](your-account#notifications). Messages don't come by email." },
						{ readers: ['run-a-team'], text: "Every Doula on the birth gets a notice, on any phone or browser where that is [turned on](your-account#notifications). If there are none, Owners and Admins get it. Messages don't come by email." }
					]
				}
			]
		},
		{
			key: 'record-the-birth',
			heading: 'Record the birth',
			words: [
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Press **Birth outcome** when the baby is here. This is what ends [on call](on-call) and starts the weeks after the birth.' },
				{ readers: ['contractor'], text: "When the baby is here, tell your Practice. A contractor can't record a birth, but an Owner, an Admin or an employed Doula can." },
				{ readers: ['contractor'], text: 'Once it is recorded, on call ends that day, and the due date goes away. The Client moves to **Ongoing care** on your [Clients](clients#the-cards) list.' }
			],
			steps: [
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Choose **The baby was born alive**.' },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Enter the day.' },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Press **Record this outcome**. The next screen lists what changed.' }
			],
			pictures: [
				{ name: 'birth-outcome', readers: ['work-alone', 'run-a-team', 'on-a-team'], alt: 'What happened to the pregnancy? There are three answers, and the first is The baby was born alive. The button is Record this outcome.' }
			],
			notes: [
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'What changes?',
					answer: 'On call ends that day, and the due date goes away. The Client moves to **Ongoing care** on your [Clients](clients#the-cards) list. The Client can still read the Birth Plan.'
				},
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'Recorded it wrong?',
					answer: [
						{ readers: ['work-alone'], text: 'Press **Birth outcome** again, then **Correct what was recorded**.' },
						{ readers: ['run-a-team'], text: "An Owner can press **Birth outcome** again, then **Correct what was recorded**. An Admin can't." },
						{ readers: ['on-a-team'], text: 'Only an Owner can correct it, so ask one.' }
					]
				}
			]
		},
		{
			key: 'after-a-loss',
			heading: 'After a loss',
			isOnScreen: false,
			words: [
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'When a pregnancy ends without a living baby, press **Birth outcome** and choose **The pregnancy ended without a living baby**. Then enter the day.' },
				{ readers: ['contractor'], text: 'When a pregnancy ends without a living baby, tell your Practice. An Owner, an Admin or an employed Doula records it.' },
				{ readers: ['work-alone'], text: 'On call ends that day, and the due date and the weeks go away. Nobody gets an email about it.' },
				{ readers: ['run-a-team', 'on-a-team'], text: 'On call ends that day, and the due date and the weeks go away. Nobody gets an email about it, so tell the other Doulas on this work yourself.' },
				{ readers: ['contractor'], text: "On call ends that day, and the due date and the weeks go away. You don't get an email about it. Under **Care** you see **Pregnancy ended**, with the day." },
				{ readers: ['work-alone', 'run-a-team'], text: 'The Client no longer sees the due date, the Birth Plan, or your words on when to call. The app never tells the Client that the pregnancy ended.' },
				{ readers: ['on-a-team', 'contractor'], text: "The Client no longer sees the due date, the Birth Plan, or your Practice's words on when to call. The app never tells the Client that the pregnancy ended." },
				{ readers: ['work-alone', 'run-a-team'], text: "Care doesn't end, and it doesn't use another Credit. Messages and Visits carry on, and you can still read the Birth Plan." },
				{ readers: ['on-a-team', 'contractor'], text: "Care doesn't end. Messages and Visits carry on, and you can still read the Birth Plan." }
			],
			notes: [
				{
					question: 'What stays the same?',
					answer: [
						{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'The Client still sees Visits, Messages, the Contract, Invoices and the number for urgent calls. Planned Visits stay, so move any that no longer fit. An open Invoice is still owed, and [Invoices](invoices) explains what you can do about it.' },
						{ readers: ['contractor'], text: 'The Client still sees Visits, Messages, the Contract, Invoices and the number for urgent calls. Planned Visits stay, so move any that no longer fit. An open Invoice is still owed, so ask an Owner or an Admin if that should change.' }
					]
				},
				{
					question: 'Did the baby live for a time?',
					answer: [
						{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Choose **The baby was born alive**, even if the baby died later. The Client can then still open the Birth Plan. Your Clients list counts the weeks since the birth.' },
						{ readers: ['contractor'], text: 'It is recorded as a live birth, even if the baby died later. The Client can then still open the Birth Plan. Your Clients list counts the weeks since the birth.' }
					]
				},
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'Recorded by mistake?',
					answer: [
						{ readers: ['work-alone'], text: 'Press **Pregnancy ended**, then **Correct what was recorded**. If you choose a live birth, the Client can open the Birth Plan again.' },
						{ readers: ['run-a-team'], text: 'An Owner can press **Pregnancy ended**, then **Correct what was recorded**. If the answer becomes a live birth, the Client can open the Birth Plan again.' },
						{ readers: ['on-a-team'], text: 'Ask an Owner to correct it. If the answer becomes a live birth, the Client can open the Birth Plan again.' }
					]
				}
			]
		},
		{
			key: 'due-date',
			readers: ['work-alone', 'run-a-team', 'on-a-team'],
			heading: 'The due date',
			words: 'Press the pencil next to the due date. The weeks and [the on-call days](on-call#births) move with it.',
			notes: [
				{
					question: 'Is it the wrong kind of care?',
					answer: 'Press **Kind of care**, and choose **Birth** or **Postpartum**.'
				}
			]
		},
		{
			key: 'doulas',
			readers: ['run-a-team', 'on-a-team', 'contractor'],
			heading: 'Doulas',
			words: [
				{ readers: ['run-a-team'], text: 'These are the Doulas on this work. Press **Change** to add an employee or take someone off. For a contractor, press **Offers**, then **Offer this work**. [Send an Offer](offers#send-an-offer) has the steps.' },
				{ readers: ['on-a-team', 'contractor'], text: 'These are the Doulas on this work with you. An Owner or an Admin adds people and takes them off.' }
			],
			pictures: [
				{ name: 'doulas', readers: ['run-a-team'], alt: 'Doulas. Priya Raman and Bethany Kroll each have Remove. Below is Add a Doula, with a list to choose from.' }
			]
		},
		{
			key: 'cant-do-this-one',
			readers: ['on-a-team', 'contractor'],
			heading: "If you can't do this one",
			words: [
				"Press **I can't do this one**. You can add a reason, and only Owners and Admins read it. They get an email.",
				"You're still on the work until one of them answers. Until then, you can press **Take back**."
			],
			pictures: [
				{ name: 'cant-do', alt: "**I can't do this one**. You stay on this work until an Owner or Admin answers. There is a box for a reason, which is optional." }
			]
		},
		{
			key: 'backup-offer',
			readers: ['work-alone'],
			heading: 'Your Offer to a backup',
			isOnScreen: false,
			words: [
				"When you [find a backup](on-call#find-a-backup), the Offer is kept with the birth. You don't get an email about the answer, so look here.",
				'Go down to **Activity** and press **Offer sent**. The Offer says **Awaiting a decision**, **Accepted**, **Declined** or **Expired**. It runs out after 7 days.',
				"After a yes, that doula joins your Practice as a contractor, and can open this Client's care. After a no, you see the reason if there is one, and you can ask someone else."
			],
			notes: [
				{
					question: 'Changed your mind?',
					answer: 'While it says **Awaiting a decision**, you can press **Withdraw**.'
				}
			]
		},
		{
			key: 'contract-and-invoices',
			heading: 'Contract and Invoices',
			words: [
				'Press **Contract** to make one and send it, or to see if the Client has signed. [Contracts](contracts#send-a-contract) explains how.',
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Once the Client has signed, press **Invoices** to bill the Client, or to see what has been sent. [Invoices](invoices#send-an-invoice) explains how.' },
				{ readers: ['contractor'], text: 'Once the Client has signed, press **Invoices** to bill the Client, or to see which are still open. You don\'t see amounts.' }
			]
		},
		{
			key: 'handoff',
			heading: 'Handoff',
			words: [
				{ readers: ['work-alone'], text: 'Press **Handoff** for one page to read before a birth. It has who is on call, the Birth Plan, the Care Plan and handoff notes.' },
				{ readers: ['run-a-team', 'on-a-team', 'contractor'], text: 'Press **Handoff** for one page to read when you take over a birth. It has who is on call, the Birth Plan, the Care Plan and handoff notes.' },
				{ readers: ['work-alone'], text: 'Press **Add a note** to say what a backup should know. The Client never sees it.' },
				{ readers: ['run-a-team', 'on-a-team', 'contractor'], text: 'Press **Add a note** to say what the next Doula should know. The Client never sees it.' }
			]
		},
		{
			key: 'end-care',
			heading: 'End care',
			words: [
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'When your work with the Client is done, press **End care** and choose why. If the pregnancy is over, record that first.' },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'The Client can still sign in, and sees **Care ended**. Any Offer still open is closed.' },
				{ readers: ['contractor'], text: 'An Owner, an Admin or an employed Doula ends care. This Client then leaves your list, and you can no longer open the care. Your fee and what you were paid stay on [Offers](offers#your-work).' }
			],
			notes: [
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'Ended it too soon?',
					answer: [
						{ readers: ['work-alone'], text: 'Press **Reopen care**. You then have to put yourself back on it as the Doula.' },
						{ readers: ['run-a-team'], text: 'Press **Reopen care**. The Doulas have to be added again.' },
						{ readers: ['on-a-team'], text: 'Ask an Owner or an Admin to reopen it.' }
					]
				}
			]
		}
	],
	next: [{ to: 'on-call' }, { to: 'schedule' }, { to: 'a-clients-page' }]
} satisfies HelpSection;
