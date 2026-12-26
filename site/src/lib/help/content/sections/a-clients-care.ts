import type { HelpSection } from '../../section.js';

export default {
	page: 'a-clients-care',
	purpose: 'One birth, or one stretch of postpartum care, from the first Visit to the last.',
	screens: [
		{
			name: 'screen-work-alone',
			readers: ['work-alone'],
			alt: "The top of Elena Marchetti's page, 37 weeks, due March 21, open on Summary. A box lists Visits, Care Plan, Birth Plan, Messages, Contract and Invoices. On call, Details and Care are beside it. Care has Care until 6 weeks after the birth, End care, Birth outcome, Kind of care, Handoff and Add care."
		},
		{
			name: 'screen-run-a-team',
			readers: ['run-a-team'],
			alt: "The top of Millie Boyd's page, 37 weeks, due March 22, open on Summary. A box lists Visits, Care Plan, Birth Plan, Messages, Contract and Invoices. On call, Doulas, Details and Care are beside it. Care has Care until 6 weeks after the birth, End care, Birth outcome, Kind of care, Handoff and Add care."
		},
		{
			name: 'screen-on-a-team',
			readers: ['on-a-team'],
			alt: "The top of Millie Boyd's page, 37 weeks, due March 22, open on Summary. A box lists Visits, Care Plan, Birth Plan, Messages, Contract and Invoices. On call, Doulas, Details and Care are beside it. Care has Care until 6 weeks after the birth, End care, Birth outcome, Kind of care, Handoff and Add care."
		},
		{
			name: 'screen-contractor',
			readers: ['contractor'],
			alt: "The top of Morgan Grier's page, 37 weeks, due March 20, open on Summary. A box lists Visits, Care Plan, Birth Plan, Messages, Contract and Invoices. On call, Doulas, Details and Care are beside it. Care has Care until 6 weeks after the birth, Birth outcome, Kind of care and Handoff."
		}
	],
	parts: [
		{
			key: 'visits',
			heading: 'Visits',
			words: [
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Press **Visits** to see what is coming up and what has been. To add one, press **Add a Visit** and enter the day and time. You can leave both empty until you know.' },
				{ readers: ['contractor'], text: 'Press **Visits** to see what is coming up and what has been. To add one of your own, press **Add a Visit** and enter the day and time. You can leave both empty until you know.' },
				'Press **Move** for a new day or time, or **Schedule** if the Visit has no day yet. **Change** is for afterwards: when it started, how long it lasted, where it was, and your notes.',
				"**To go over** is a list you share with the Client for the next Visit. Whatever you don't mark done moves on to the one after.",
				{ readers: ['run-a-team'], text: '**Reassign** gives a Visit to another Doula. That Doula gets an email, and so does the one who had it.' }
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
					answer: 'After signing in, the Client sees each Visit that has a day, and who is coming. The Client sees **To go over** too, and can add to it. Keep private things in your notes. The Client never sees those.'
					},
					{
						question: 'Does the Client get an email?',
						answer: "Yes, when you add a Visit with a day that's still to come, or move one. If it has no day yet, the email goes when you give it one. A Client who hasn't set up a sign-in gets none, so let that Client know yourself."
				},
				{
					question: 'Did the Client ask for a Visit?',
					answer: [
						{ readers: ['work-alone'], text: 'It shows at the top of **Summary**, and you get an email.' },
						{ readers: ['run-a-team'], text: 'It shows at the top of **Summary**. The Doulas on the birth get an email. If there are none, every Owner and Admin does.' },
						{ readers: ['on-a-team', 'contractor'], text: 'It shows at the top of **Summary**, and every Doula on the birth gets an email.' }
					]
				},
				{
					question: 'What is **Hours**?',
					answer: "It's below your Visits when the [Contract](contracts#send-a-contract) has a number of hours in it. It counts how long each postpartum Visit lasted, and shows what is left."
				},
				{
					readers: ['on-a-team', 'contractor'],
					question: 'Is a Visit for someone else?',
					answer: 'You can add only your own. An Owner or an Admin can add one for another Doula, or give yours to someone else.'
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
					answer: 'You choose them in [Settings](settings/care-plan), and they can differ from the Birth Plan.'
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
				{ name: 'birth-plan-work-alone', readers: ['work-alone'], alt: "A Birth Plan with 3 of 7 questions answered, last changed January 5. Elena hasn't read it yet. The buttons are Print or save as a PDF and Change the Birth Plan." },
				{ name: 'birth-plan', readers: ['run-a-team', 'on-a-team', 'contractor'], alt: "A Birth Plan with 13 of 15 questions answered, last changed February 16. Millie hasn't read it yet. The buttons are Print or save as a PDF and Change the Birth Plan." }
			],
			notes: [
				{
					question: 'Want different questions?',
					answer: [
						{ readers: ['work-alone', 'run-a-team'], text: 'You choose them in [Settings](settings/birth-plan).' },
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
			key: 'messages',
			heading: 'Messages',
			words: [
				{ readers: ['work-alone'], text: 'Press **Messages** to write to the Client. The Client reads it after signing in, and answers in the same place.' },
				{ readers: ['run-a-team', 'on-a-team', 'contractor'], text: "Press **Messages** to write to the Client. Everyone employed at the Practice can read these Messages, and so can a contractor who's a Doula here." },
				'The paperclip adds one picture or PDF, up to 10 MB.'
			],
			pictures: [
				{ name: 'messages', readers: ['run-a-team', 'on-a-team', 'contractor'], alt: 'Messages with Millie. One from Renata Alvarez is on the right, and two from Millie are on the left. Below are a paperclip, a box to write in, and Send.' }
			],
			notes: [
				{
					question: 'Who else can read them?',
					answer: 'A support person can, such as a partner, if the Client shares Messages with that person.'
				},
				{
					question: "Can't write to the Client?",
					answer: "The Client has to be able to sign in first. You can [send an invite](a-clients-page#invite-the-client) from the Client's page."
				},
				{
					question: 'How do you know when one comes in?',
					answer: [
						{ readers: ['work-alone', 'contractor'], text: "Your phone or browser tells you, if you turned that on in [your account](your-account#notifications). Messages don't come by email." },
						{ readers: ['on-a-team'], text: "If you're one of the Doulas on the birth, your phone or browser tells you. You turn that on in [your account](your-account#notifications). Messages don't come by email." },
						{ readers: ['run-a-team'], text: "Every Doula on the birth gets a notice, on any phone or browser where that is [turned on](your-account#notifications). If there are none, Owners and Admins get it. Messages don't come by email." }
					]
				}
			]
		},
		{
			key: 'contract-and-invoices',
			heading: 'Contract and Invoices',
			words: [
				'Press **Contract** to make one and send it, or to see if the Client has signed. [Contracts](contracts#send-a-contract) explains how.',
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Once the Client has signed, press **Invoices** to bill the Client, or to see what has been sent. [Invoices](invoices#send-an-invoice) explains how.' },
				{ readers: ['contractor'], text: 'Once the Client has signed, press **Invoices** to bill the Client, or to see which are still open. You don\'t see amounts.' },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Below the Invoices, **Payer** says who pays for the care. Unless you change it, that is **Private pay**, which means the Client. For an insurer or Medicaid, press **Record who pays**.' },
				{ readers: ['work-alone', 'run-a-team'], text: 'A Superbill is a receipt the Client can send to an insurer to ask for money back. Go to **Invoices** and press **Start a Superbill**.' }
			]
		},
		{
			key: 'time-away',
			heading: 'Change or clear time away',
			words: [
				{ readers: ['work-alone'], text: 'When you [add time away](on-call#add-time-away), it goes on every birth it touches. If your plans change, fix it on each of those births. **Add time away** on this screen is for this birth only.' },
				{ readers: ['run-a-team'], text: 'When you [add time away](on-call#add-time-away), it goes on every birth it touches. If plans change, fix it on each of those births. You can do that for any Doula. **Add time away** on this screen is for this birth only.' },
				{ readers: ['on-a-team', 'contractor'], text: 'When you [add time away](on-call#add-time-away), it goes on every birth it touches. If your plans change, fix it on each of those births. You can change only your own. **Add time away** on this screen is for this birth only.' }
			],
			steps: [
				'Under **On call**, press **Add time away**. Any time away already on this birth is listed. If there is none, you can add some.',
				'Press **Change** to enter a new start or end, then **Save this time**.',
				'Or press **Clear** to take it off, then **Clear it**.'
			],
			notes: [
				{
					question: 'What happens when you clear it?',
					answer: [
						{ readers: ['work-alone'], text: "You're on call again for those hours. A backup who said yes to your Offer stays on this birth. Press **Change days** to set who has which days." },
						{ readers: ['run-a-team'], text: "That Doula is on call again for those hours. A Doula you put on to fill the gap keeps those days. Press **Change days** if you don't need both." },
						{ readers: ['on-a-team', 'contractor'], text: "You're on call again for those hours. A Doula put on to fill the gap keeps those days until an Owner or an Admin changes them." }
					]
				},
				{
					readers: ['work-alone', 'run-a-team'],
					question: 'Should on call start sooner, or later?',
					answer: 'Under **On call**, press **Change start**. It changes this birth only. For every birth, change the [On-call rule](on-call#on-call-rule).'
				}
			]
		},
		{
			key: 'doulas',
			readers: ['run-a-team', 'on-a-team', 'contractor'],
			heading: 'Doulas',
			words: [
				{ readers: ['run-a-team'], text: "These are the Doulas for this care. Press **Change** to add an employee or take someone off. If nobody is on it yet, press **Add a Doula**. Unless it's you, that Doula gets an email." },
				{ readers: ['run-a-team'], text: "For a contractor, press **Offers**, then **Offer to a Doula**. [Send an Offer](offers#send-an-offer) has the steps. Once you've paid a contractor, press **Doula fees**, then **Record fee payment**." },
				{ readers: ['on-a-team', 'contractor'], text: 'These are the Doulas for this care, with you. An Owner or an Admin adds people and takes them off.' }
			],
			pictures: [
				{ name: 'doulas', readers: ['run-a-team'], alt: 'Doulas. Priya Raman and Bethany Kroll each have Remove. Below is Add a Doula, with a list to choose from.' }
			],
			notes: [
				{
					readers: ['run-a-team'],
					question: "Did a Doula press **I can't do this one**?",
					answer: 'You get an email, and the request shows at the top of this screen. Press **Remove** to take the Doula off. To keep an employee on, press **Keep on**.'
				}
			]
		},
		{
			key: 'cant-do-this-one',
			readers: ['on-a-team', 'contractor'],
			heading: "If you can't do this one",
			words: [
				"Press **I can't do this one**. You can add a reason, and only Owners and Admins read it. They get an email.",
				"You're still on until one of them answers. Until then, you can press **Take back**."
			],
			pictures: [
				{ name: 'cant-do', alt: "**I can't do this one**. You stay on until an Owner or Admin answers. There is a box for a reason, which is optional." }
			]
		},
		{
			key: 'backup-offer',
			readers: ['work-alone'],
			heading: 'Your Offer to a backup',
			isOnScreen: false,
			words: [
				"When you [find a backup](on-call#find-a-backup), the Offer is kept with the birth. You don't get an email about the answer, so look here.",
				'Under **Doulas**, press **Offers**. The Offer says **Awaiting a decision**, **Accepted**, **Declined** or **Expired**. It runs out after 7 days.',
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
			key: 'due-date',
			readers: ['work-alone', 'run-a-team', 'on-a-team'],
			heading: 'The due date',
			words: [
				'Press the pencil next to the due date. If a birth has no date yet, press **Add due date**.',
				{ readers: ['work-alone'], text: 'The weeks and [on call](on-call#births) move with it. If you chose your own days for this birth, those stay, so check them.' },
				{ readers: ['run-a-team', 'on-a-team'], text: 'The weeks and [on call](on-call#births) move with it. Days chosen for each Doula stay as they are, so check them.' }
			],
			notes: [
				{
					question: "Won't the date save?",
					answer: [
						{ readers: ['work-alone', 'run-a-team'], text: "A date more than 8 weeks from the first one gets a warning. If it's right, press **Save this date anyway**." },
						{ readers: ['on-a-team'], text: 'You can move it up to 8 weeks from the first one. For more than that, ask an Owner or an Admin.' }
					]
				},
				{
					question: "Can't change the date?",
					answer: 'The date goes away once you record how the pregnancy ended, so there is nothing left to change.'
				},
				{
					question: 'Is it the wrong kind of care?',
					answer: "Press **Kind of care**, and choose **Birth** or **Postpartum**. You can't choose **Birth** after the birth outcome is recorded."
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
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Choose **A baby was born alive**.' },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Enter how many babies there were. If there was more than one, enter how many were born alive too.' },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Enter the day. If there was more than one baby, enter the day the last was born.' },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Press **Record this outcome**. The next screen lists what changed.' }
			],
			pictures: [
				{ name: 'birth-outcome', readers: ['work-alone', 'run-a-team', 'on-a-team'], alt: 'What happened to the pregnancy? There are three answers, and the first is A baby was born alive. The button is Record this outcome.' }
			],
			notes: [
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'What changes?',
					answer: 'On call ends that day, and the due date goes away. The Client moves to **Ongoing care** on your [Clients](clients#the-cards) list. If every baby was born alive, the Client can still read the Birth Plan.'
				},
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'Recorded it wrong?',
					answer: [
						{ readers: ['work-alone'], text: 'Press **Birth outcome** again, then **Correct what was recorded**. If the baby is not here yet, press **Remove this record**.' },
						{ readers: ['run-a-team'], text: "An Owner can press **Birth outcome** again, then **Correct what was recorded**. If the baby is not here yet, the Owner presses **Remove this record**. An Admin can't do either." },
						{ readers: ['on-a-team'], text: 'Only an Owner can correct it or remove it, so ask one.' }
					]
				}
			]
		},
		{
			key: 'after-a-loss',
			heading: 'After a loss',
			isOnScreen: false,
			words: [
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'When a pregnancy ends without a living baby, press **Birth outcome** and choose **The pregnancy ended without a living baby**. Enter how many babies and the day, then press **Record this outcome**.' },
				{ readers: ['contractor'], text: 'When a pregnancy ends without a living baby, tell your Practice. An Owner, an Admin or an employed Doula records it.' },
				{ readers: ['work-alone'], text: 'On call ends that day, and the due date and the weeks go away. Nobody gets an email about it.' },
				{ readers: ['run-a-team', 'on-a-team'], text: 'On call ends that day, and the due date and the weeks go away. Nobody gets an email about it, so tell the other Doulas yourself.' },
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
						{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Choose **A baby was born alive**, even if the baby died later. The Client still sees the Birth Plan and your words on when to call. Your screens count the days and weeks since the birth.' },
						{ readers: ['contractor'], text: "It is recorded as a live birth, even if the baby died later. The Client still sees the Birth Plan and your Practice's words on when to call. Your screens count the days and weeks since the birth." }
					]
				},
				{
					question: 'Was only one of the babies born alive?',
					answer: [
						{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Choose **A baby was born alive**, then enter how many babies there were and how many were born alive. The Client no longer sees the Birth Plan, and you still can.' },
						{ readers: ['contractor'], text: 'It is recorded as a live birth, with how many were born alive. The Client no longer sees the Birth Plan, and you still can.' }
					]
				},
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'Recorded by mistake?',
					answer: [
						{ readers: ['work-alone'], text: 'Press **Pregnancy ended**. If the pregnancy is still going, press **Remove this record**. The due date, on call and the Birth Plan come back.' },
						{ readers: ['run-a-team'], text: 'An Owner can press **Pregnancy ended**. If the pregnancy is still going, the Owner presses **Remove this record**. The due date, on call and the Birth Plan come back.' },
						{ readers: ['on-a-team'], text: 'Ask an Owner to fix it. If the pregnancy is still going, an Owner can remove the record. The due date, on call and the Birth Plan come back.' }
					]
				},
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'Does something else need correcting?',
					answer: [
						{ readers: ['work-alone'], text: 'Press **Pregnancy ended**, then **Correct what was recorded**. Once care has ended, you can still correct the record, but not remove it.' },
						{ readers: ['run-a-team'], text: 'An Owner can press **Pregnancy ended**, then **Correct what was recorded**. Once care has ended, the record can still be corrected, but not removed.' },
						{ readers: ['on-a-team'], text: 'Ask an Owner. Once care has ended, the record can still be corrected, but not removed.' }
					]
				}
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
				{ readers: ['work-alone', 'run-a-team'], text: "**Care until** says when care should be over. Care doesn't end by itself on that day. To change it for this Client, press the pencil next to it. For everyone, go to [Length of care](settings/care-length).", builtLabels: { 'Care until': 'the words Care until, then a number of weeks after the birth or a day' } },
				{ readers: ['on-a-team', 'contractor'], text: "**Care until** says when care should be over. Care doesn't end by itself on that day. An Owner or an Admin can change it.", builtLabels: { 'Care until': 'the words Care until, then a number of weeks after the birth or a day' } },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'When your care for the Client is over, press **End care** and choose why. You have to record the birth outcome first, for postpartum care too.' },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'If the Client left before the end and you never heard, press **Birth outcome**. Choose **Not known how the pregnancy ended**.' },
				{ readers: ['work-alone', 'run-a-team', 'on-a-team'], text: 'Before you choose why, you see any booked Visits, unused hours and money still to come. Ending care leaves those as they are, so press one to deal with it first.' },
				{ readers: ['work-alone', 'run-a-team'], text: "The Client can still sign in, and sees **Care ended**. Any Offer still open is closed. [Added care](contracts#add-care-to-a-contract) the Client hasn't signed for is taken back." },
				{ readers: ['on-a-team'], text: "The Client can still sign in, and sees **Care ended**. Any Offer still open is closed. If more care was added to the Contract and isn't signed yet, that's taken back too." },
				{ readers: ['contractor'], text: 'An Owner, an Admin or an employed Doula ends care. This Client then leaves your list, and you can no longer open the care. Your fee and what you were paid stay on [Offers](offers#your-work).' }
			],
			notes: [
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'No **End care** button?',
					answer: 'Before care starts, you see **Start care** there. Care starts when you press it, or when the first Visit gets a day. To end care before that, press **Kind of care**, then **End care**.'
				},
				{
					readers: ['work-alone', 'run-a-team', 'on-a-team'],
					question: 'Ended it too soon, or does the Client want more?',
					answer: [
						{ readers: ['work-alone'], text: 'Press **Reopen care**, which uses no Credit. You then have to put yourself back on it as the Doula. To sell more care, [add it to the Contract](contracts#add-care-to-a-contract).' },
						{ readers: ['run-a-team'], text: 'Press **Reopen care**, which uses no Credit. Then add your employees again. A contractor comes back only with a new [Offer](offers#send-an-offer). To sell more care, [add it to the Contract](contracts#add-care-to-a-contract).' },
						{ readers: ['on-a-team'], text: 'Ask an Owner or an Admin to reopen it.' }
					]
				}
			]
		}
	],
	related: [{ to: 'on-call' }, { to: 'schedule' }, { to: 'a-clients-page' }]
} satisfies HelpSection;
