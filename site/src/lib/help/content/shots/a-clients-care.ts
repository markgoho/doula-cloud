import type { ShotList } from '../../shots.js';

const SOLO = { practice: 'solo-practice' } as const;
const ELENA = { path: 'engagements/{engagement}', client: 'Elena Marchetti' } as const;
const MILLIE = { path: 'engagements/{engagement}', client: 'Millie Boyd' } as const;
const MORGAN = { path: 'engagements/{engagement}', client: 'Morgan Grier' } as const;

const CANT_DO = { role: 'button', name: "I can't do this one" } as const;
// The number goes on the row's icon, clear of its name.
const ON_ICON = { x: -26 } as const;
// Beside the row instead, so three numbers in a column stay apart when the page is 320 wide.
const AFTER_ROW = { x: 170 } as const;
const FIRST_VISIT = {
	to: [
		{ role: 'heading', name: 'Coming up' },
		{ role: 'button', name: 'Add to the list' },
		{ css: '#visits li', nth: 0 }
	]
} as const;

export default {
	page: 'a-clients-care',
	shots: [
		{
			name: 'screen',
			eachReader: ['work-alone'],
			signIn: SOLO,
			...ELENA,
			height: 1030,
			markers: [
				{ part: 'visits', at: { role: 'link', name: 'Visits' }, nudge: ON_ICON },
				{ part: 'birth-plan', at: { role: 'link', name: 'Birth Plan' }, nudge: ON_ICON },
				{ part: 'care-plan', at: { role: 'link', name: 'Care Plan' }, nudge: AFTER_ROW },
				{ part: 'messages', at: { role: 'heading', name: 'Messages' } },
				{ part: 'record-the-birth', at: { role: 'link', name: 'Birth outcome' }, nudge: ON_ICON },
				{ part: 'due-date', at: { role: 'button', name: 'Change due date' }, nudge: { x: 48 } },
				{ part: 'contract-and-invoices', at: { role: 'heading', name: 'Billing' }, nudge: { x: 110 } },
				{ part: 'handoff', at: { role: 'link', name: 'Handoff' }, nudge: { y: -20 } },
				{ part: 'end-care', at: { role: 'button', name: 'End care' }, nudge: { x: 128 } }
			]
		},
		{
			name: 'screen',
			eachReader: ['run-a-team', 'on-a-team'],
			...MILLIE,
			height: 1500,
			markers: [
				{ part: 'visits', at: { role: 'link', name: 'Visits' }, nudge: ON_ICON },
				{ part: 'birth-plan', at: { role: 'link', name: 'Birth Plan' }, nudge: ON_ICON },
				{ part: 'care-plan', at: { role: 'link', name: 'Care Plan' }, nudge: AFTER_ROW },
				{ part: 'messages', at: { role: 'heading', name: 'Messages' } },
				{ part: 'record-the-birth', at: { role: 'link', name: 'Birth outcome' }, nudge: ON_ICON },
				{ part: 'due-date', at: { role: 'button', name: 'Change due date' }, nudge: { x: 48 } },
				{ part: 'doulas', at: { role: 'heading', name: 'Doulas' } },
				{ part: 'cant-do-this-one', at: CANT_DO, nudge: { y: -18 }, readers: ['on-a-team'] },
				{ part: 'contract-and-invoices', at: { role: 'heading', name: 'Billing' }, nudge: { x: 110 } },
				{ part: 'handoff', at: { role: 'link', name: 'Handoff' }, nudge: { y: -20 } },
				{ part: 'end-care', at: { role: 'button', name: 'End care' }, nudge: { x: 128 } }
			]
		},
		{
			name: 'screen',
			eachReader: ['contractor'],
			...MORGAN,
			height: 1170,
			markers: [
				{ part: 'visits', at: { role: 'link', name: 'Visits' }, nudge: ON_ICON },
				{ part: 'birth-plan', at: { role: 'link', name: 'Birth Plan' }, nudge: ON_ICON },
				{ part: 'care-plan', at: { role: 'link', name: 'Care Plan' }, nudge: AFTER_ROW },
				{ part: 'messages', at: { role: 'heading', name: 'Messages' } },
				{ part: 'record-the-birth', at: { role: 'link', name: 'Birth outcome' }, nudge: ON_ICON },
				{ part: 'doulas', at: { role: 'heading', name: 'Doulas' } },
				{ part: 'cant-do-this-one', at: CANT_DO, nudge: { y: -18 } },
				{ part: 'contract-and-invoices', at: { role: 'heading', name: 'Billing' }, nudge: { x: 110 } },
				{ part: 'handoff', at: { role: 'link', name: 'Handoff' }, nudge: { y: -20 } },
				{ part: 'end-care', at: { role: 'heading', name: 'Care' }, nudge: { x: 160 } }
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
			crop: { to: [{ role: 'heading', name: 'Birth Plan' }, { text: 'Elena has not read it yet' }, { role: 'button', name: 'Change the Birth Plan' }] }
		},
		{
			name: 'birth-plan',
			reader: 'on-a-team',
			...MILLIE,
			path: 'engagements/{engagement}#birth-plan',
			width: 600,
			crop: { to: [{ role: 'heading', name: 'Birth Plan' }, { text: 'Millie has not read it yet' }, { role: 'button', name: 'Change the Birth Plan' }] }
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
			width: 600,
			crop: { to: [{ role: 'heading', name: 'Messages' }, { role: 'button', name: 'Send' }] }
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
			crop: { to: [{ role: 'heading', name: 'Doulas', within: { css: 'dialog[open]' } }, { role: 'combobox', within: { css: 'dialog[open]' } }, { role: 'button', name: 'Cancel', within: { css: 'dialog[open]' } }] }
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
