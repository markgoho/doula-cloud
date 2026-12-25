import type { ShotList, Step } from '../../shots.js';

const ADD_TIME_AWAY = { press: { role: 'link', name: 'Add time away' } } as const;
const CONTINUE: Step = { press: { role: 'button', name: 'Continue' } };
const FILL_A_GAP = { press: { role: 'button', name: 'Add a Doula', isPartial: true, nth: 0 } } as const;
const FIND_A_BACKUP = { press: { role: 'button', name: 'Find a backup', isPartial: true } } as const;
const DAYS = { role: 'combobox', name: 'Days' } as const;
const DAYS_AWAY: readonly Step[] = [
	{ fill: { label: 'From' }, with: '2027-03-11T08:00' },
	{ fill: { label: 'Until' }, with: '2027-03-14T08:00' }
];

export default {
	page: 'on-call',
	shots: [
		{
			name: 'screen',
			eachReader: ['work-alone', 'run-a-team', 'on-a-team', 'contractor'],
			path: 'on-call',
			markers: [
				{ part: 'tonight', at: { role: 'heading', name: 'Tonight' }, nudge: { x: -36, y: 6 } },
				{ part: 'births', at: { role: 'heading', name: 'Births' }, readers: ['work-alone'], nudge: { x: -36 } },
				{ part: 'births', at: { role: 'heading', name: 'Births' }, readers: ['contractor'], nudge: { x: -36, y: -10 } },
				{ part: 'births', at: { role: 'link', name: 'Births' }, readers: ['run-a-team', 'on-a-team'], nudge: { x: 237, y: -8 } },
				// After the last menu in the row, where a phone's number covers none of them.
				{ part: 'choose-the-days', at: DAYS, readers: ['work-alone'], nudge: { x: 427, y: -12 } },
				{ part: 'choose-the-days', at: DAYS, readers: ['run-a-team'], nudge: { x: 583, y: -12 } },
				{ part: 'choose-the-days', at: DAYS, readers: ['on-a-team'], nudge: { x: 388, y: -12 } },
				{ part: 'choose-the-days', at: DAYS, readers: ['contractor'], nudge: { x: 229, y: -12 } },
				{ part: 'find-a-backup', at: FIND_A_BACKUP.press, readers: ['work-alone'], nudge: { x: 34, y: 65 } },
				{ part: 'fill-a-gap', at: FILL_A_GAP.press, readers: ['run-a-team'], nudge: { x: 207 } },
				{ part: 'add-time-away', at: ADD_TIME_AWAY.press, readers: ['work-alone', 'run-a-team'], nudge: { x: 120, y: 80 } },
				{ part: 'add-time-away', at: ADD_TIME_AWAY.press, readers: ['on-a-team', 'contractor'], nudge: { x: 246 } },
				{ part: 'on-call-rule', at: { role: 'link', name: 'On-call rule' }, readers: ['work-alone', 'run-a-team'], nudge: { x: 210 } }
			]
		},
		{ name: 'tonight', eachReader: ['work-alone', 'run-a-team', 'on-a-team', 'contractor'], path: 'on-call', crop: { to: { css: '.tonight' } } },
		{
			name: 'births',
			eachReader: ['work-alone', 'run-a-team', 'on-a-team'],
			path: 'on-call',
			crop: { to: [{ css: '.axis-row' }, { css: '.timeline .rows > li', nth: 1 }], padding: 12 }
		},
		{ name: 'births-contractor', reader: 'contractor', path: 'on-call', crop: { to: [{ css: '.axis-row' }, { css: '.timeline .rows > li' }], padding: 6 } },
		{
			name: 'backup',
			reader: 'work-alone',
			path: 'on-call',
			steps: [FIND_A_BACKUP],
			crop: { to: [{ role: 'heading', name: 'Find a backup' }, { role: 'button', name: 'Send Offer' }] }
		},
		{
			name: 'available',
			reader: 'run-a-team',
			path: 'on-call',
			steps: [FILL_A_GAP],
			crop: { to: [{ css: 'dialog .people > li', nth: 6 }, { css: 'dialog .people > li', nth: 9 }] }
		},
		{
			name: 'when',
			reader: 'work-alone',
			path: 'on-call',
			steps: [ADD_TIME_AWAY, ...DAYS_AWAY],
			crop: { to: [{ role: 'heading', name: 'When are you away?' }, { role: 'button', name: 'Continue' }] }
		},
		{
			name: 'cover',
			eachReader: ['on-a-team', 'contractor'],
			path: 'on-call',
			steps: [ADD_TIME_AWAY, ...DAYS_AWAY, CONTINUE],
			crop: { to: [{ role: 'heading', name: 'Who is covering?' }, { role: 'button', name: 'Continue' }] }
		},
		{
			name: 'cover',
			eachReader: ['run-a-team'],
			path: 'on-call',
			steps: [ADD_TIME_AWAY, { choose: 'Priya Raman', from: { label: 'Who is away?' } }, CONTINUE, ...DAYS_AWAY, CONTINUE],
			crop: { to: [{ role: 'heading', name: 'Who is covering?' }, { role: 'button', name: 'Continue' }] }
		},
		{
			name: 'rule',
			reader: 'run-a-team',
			path: 'settings/on-call',
			crop: { to: [{ role: 'group', name: 'When on call starts' }, { label: 'On call changes over at' }] }
		}
	]
} satisfies ShotList;
