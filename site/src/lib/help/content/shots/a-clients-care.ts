import type { ShotList } from '../../shots.js';

const SOLO = { practice: 'solo-practice' } as const;
const ELENA = { path: 'engagements/{engagement}', client: 'Elena Marchetti' } as const;
const MILLIE = { path: 'engagements/{engagement}', client: 'Millie Boyd' } as const;
const MORGAN = { path: 'engagements/{engagement}', client: 'Morgan Grier' } as const;

const CANT_DO = { role: 'button', name: "I can't do this one" } as const;
// The box of lines under Summary, not the tabs with the same names.
const SUMMARY = { css: '.rp-top > ul' } as const;
// Lines in the box are closer than two numbers are wide on a page 320 across, so they go left and right by turns.
const LEFT = { x: 140 } as const;
const RIGHT = { x: 300 } as const;
const BESIDE_HEADING = { x: 250 } as const;
const FIRST_VISIT = {
	to: [
		{ role: 'heading', name: 'Coming up' },
		{ role: 'button', name: 'Add to the list' },
		{ css: '#visits li', nth: 0 }
	],
	padding: 4
} as const;

export default {
	page: 'a-clients-care',
	shots: [
		{
			name: 'screen',
			eachReader: ['work-alone'],
			signIn: SOLO,
			...ELENA,
			height: 1275,
			markers: [
				{ part: 'visits', at: { role: 'link', name: 'Visits', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'care-plan', at: { role: 'link', name: 'Care Plan', isPartial: true, within: SUMMARY }, nudge: RIGHT },
				{ part: 'birth-plan', at: { role: 'link', name: 'Birth Plan', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'messages', at: { role: 'link', name: 'Messages', isPartial: true, within: SUMMARY }, nudge: RIGHT },
				{ part: 'contract-and-invoices', at: { role: 'link', name: 'Contract', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'time-away', at: { role: 'heading', name: 'On call' }, nudge: BESIDE_HEADING },
				{ part: 'due-date', at: { role: 'button', name: 'Change due date' }, nudge: { x: 110 } },
				{ part: 'record-the-birth', at: { role: 'link', name: 'Birth outcome', isPartial: true }, nudge: { x: 330, y: 45 } },
				{ part: 'handoff', at: { role: 'link', name: 'Handoff' }, nudge: { x: -45, y: 20 } },
				{ part: 'end-care', at: { role: 'button', name: 'End care' }, nudge: { x: 183 } }
			]
		},
		{
			name: 'screen',
			eachReader: ['run-a-team'],
			...MILLIE,
			height: 1685,
			markers: [
				{ part: 'visits', at: { role: 'link', name: 'Visits', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'care-plan', at: { role: 'link', name: 'Care Plan', isPartial: true, within: SUMMARY }, nudge: RIGHT },
				{ part: 'birth-plan', at: { role: 'link', name: 'Birth Plan', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'messages', at: { role: 'link', name: 'Messages', isPartial: true, within: SUMMARY }, nudge: RIGHT },
				{ part: 'contract-and-invoices', at: { role: 'link', name: 'Contract', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'time-away', at: { role: 'heading', name: 'On call' }, nudge: BESIDE_HEADING },
				{ part: 'doulas', at: { role: 'heading', name: 'Doulas' }, nudge: BESIDE_HEADING },
				{ part: 'due-date', at: { role: 'button', name: 'Change due date' }, nudge: { x: 110 } },
				{ part: 'record-the-birth', at: { role: 'link', name: 'Birth outcome', isPartial: true }, nudge: { x: 330, y: 45 } },
				{ part: 'handoff', at: { role: 'link', name: 'Handoff' }, nudge: { x: -45, y: 20 } },
				{ part: 'end-care', at: { role: 'button', name: 'End care' }, nudge: { x: 183 } }
			]
		},
		{
			name: 'screen',
			eachReader: ['on-a-team'],
			...MILLIE,
			height: 1545,
			markers: [
				{ part: 'visits', at: { role: 'link', name: 'Visits', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'care-plan', at: { role: 'link', name: 'Care Plan', isPartial: true, within: SUMMARY }, nudge: RIGHT },
				{ part: 'birth-plan', at: { role: 'link', name: 'Birth Plan', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'messages', at: { role: 'link', name: 'Messages', isPartial: true, within: SUMMARY }, nudge: RIGHT },
				{ part: 'contract-and-invoices', at: { role: 'link', name: 'Contract', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'time-away', at: { role: 'heading', name: 'On call' }, nudge: BESIDE_HEADING },
				{ part: 'doulas', at: { role: 'heading', name: 'Doulas' }, nudge: BESIDE_HEADING },
				{ part: 'cant-do-this-one', at: CANT_DO, nudge: { x: 245 } },
				{ part: 'due-date', at: { role: 'button', name: 'Change due date' }, nudge: { x: 110 } },
				{ part: 'record-the-birth', at: { role: 'link', name: 'Birth outcome', isPartial: true }, nudge: { x: 330, y: 45 } },
				{ part: 'handoff', at: { role: 'link', name: 'Handoff' }, nudge: { x: -45, y: 20 } },
				{ part: 'end-care', at: { role: 'button', name: 'End care' }, nudge: { x: 183 } }
			]
		},
		{
			name: 'screen',
			eachReader: ['contractor'],
			...MORGAN,
			height: 1525,
			markers: [
				{ part: 'visits', at: { role: 'link', name: 'Visits', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'care-plan', at: { role: 'link', name: 'Care Plan', isPartial: true, within: SUMMARY }, nudge: RIGHT },
				{ part: 'birth-plan', at: { role: 'link', name: 'Birth Plan', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'messages', at: { role: 'link', name: 'Messages', isPartial: true, within: SUMMARY }, nudge: RIGHT },
				{ part: 'contract-and-invoices', at: { role: 'link', name: 'Contract', isPartial: true, within: SUMMARY }, nudge: LEFT },
				{ part: 'time-away', at: { role: 'heading', name: 'On call' }, nudge: BESIDE_HEADING },
				{ part: 'doulas', at: { role: 'heading', name: 'Doulas' }, nudge: BESIDE_HEADING },
				{ part: 'cant-do-this-one', at: CANT_DO, nudge: { x: 245 } },
				{ part: 'record-the-birth', at: { role: 'link', name: 'Birth outcome', isPartial: true }, nudge: { x: 330, y: 45 } },
				{ part: 'handoff', at: { role: 'link', name: 'Handoff' }, nudge: { x: -45, y: 20 } },
				{ part: 'end-care', at: { role: 'heading', name: 'Care' }, nudge: BESIDE_HEADING }
			]
		},
		{ name: 'visits-work-alone', reader: 'work-alone', signIn: SOLO, ...ELENA, path: 'engagements/{engagement}#visits', crop: FIRST_VISIT },
		{ name: 'visits', eachReader: ['run-a-team', 'on-a-team'], ...MILLIE, path: 'engagements/{engagement}#visits', crop: FIRST_VISIT },
		{ name: 'visits-contractor', reader: 'contractor', ...MORGAN, path: 'engagements/{engagement}#visits', crop: FIRST_VISIT },
		{
			name: 'birth-plan-work-alone',
			reader: 'work-alone',
			signIn: SOLO,
			...ELENA,
			path: 'engagements/{engagement}#birth-plan',
			width: 600,
			crop: { to: [{ text: 'Answered' }, { text: "Elena hasn't read it yet" }, { role: 'button', name: 'Change the Birth Plan' }] }
		},
		{
			name: 'birth-plan',
			reader: 'on-a-team',
			...MILLIE,
			path: 'engagements/{engagement}#birth-plan',
			width: 600,
			crop: { to: [{ text: 'Answered' }, { text: "Millie hasn't read it yet" }, { role: 'button', name: 'Change the Birth Plan' }] }
		},
		{
			name: 'care-plan',
			reader: 'on-a-team',
			...MILLIE,
			path: 'engagements/{engagement}#care-plan',
			width: 600,
			crop: { to: [{ role: 'heading', name: 'After the birth' }, { role: 'button', name: 'Help lined up', isPartial: true }] }
		},
		{
			name: 'messages',
			reader: 'on-a-team',
			...MILLIE,
			path: 'engagements/{engagement}#messages',
			width: 600,
			crop: { to: [{ text: 'Sat, Feb 27' }, { role: 'textbox', name: 'Message', isPartial: true }, { css: '#messages form' }, { role: 'button', name: 'Send' }] }
		},
		{
			name: 'birth-outcome',
			reader: 'work-alone',
			signIn: SOLO,
			...ELENA,
			path: 'engagements/{engagement}#birth-outcome',
			crop: { to: [{ role: 'heading', name: 'Birth outcome' }, { css: '#birth-outcome fieldset', nth: 0 }, { role: 'button', name: 'Record this outcome' }] }
		},
		{
			name: 'doulas',
			reader: 'run-a-team',
			...MILLIE,
			path: 'engagements/{engagement}#add-doula',
			crop: { to: [{ role: 'heading', name: 'Doulas', within: { css: 'dialog[open]' } }, { role: 'group', within: { css: 'dialog[open]' } }, { role: 'button', name: 'Cancel', within: { css: 'dialog[open]' } }] }
		},
		{
			name: 'cant-do',
			reader: 'on-a-team',
			...MILLIE,
			steps: [{ press: CANT_DO }],
			crop: { to: [{ role: 'heading', name: "I can't do this one" }, { css: 'dialog[open] textarea' }, { ...CANT_DO, within: { css: 'dialog[open]' } }] }
		}
	]
} satisfies ShotList;
