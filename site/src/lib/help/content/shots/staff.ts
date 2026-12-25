import type { ShotList } from '../../shots.js';

const OPEN_PRIYA = { press: { role: 'link', name: 'Priya Raman' } } as const;
const OPEN_FERN = { press: { role: 'link', name: 'Fern Okada' } } as const;

export default {
	page: 'staff',
	shots: [
		{
			name: 'screen',
			eachReader: ['work-alone', 'run-a-team'],
			path: 'staff',
			markers: [
				{ part: 'the-list', at: { css: '.people .person', nth: 0 }, nudge: { x: 403, y: 36 } },
				{ part: 'invite', at: { role: 'link', name: 'Invite a Staff member' }, nudge: { x: 300 } }
			]
		},
		{
			name: 'person',
			reader: 'run-a-team',
			path: 'staff',
			steps: [OPEN_PRIYA],
			crop: { to: [{ role: 'heading', name: 'Priya Raman' }, { role: 'link', name: 'Tessa Moreau', isPartial: true }], padding: 8 }
		},
		{
			name: 'invite',
			eachReader: ['work-alone', 'run-a-team'],
			path: 'invite',
			crop: { to: [{ role: 'heading', name: 'Invite a Staff member' }, { role: 'button', name: 'Send invite' }] }
		},
		{
			name: 'remove',
			reader: 'run-a-team',
			path: 'staff',
			steps: [OPEN_FERN, { press: { role: 'button', name: 'Remove from this Practice' } }],
			crop: { to: [{ role: 'heading', name: 'Remove from this Practice' }, { role: 'button', name: 'Remove from this Practice', within: { css: 'dialog[open]' } }], padding: 12 }
		}
	]
} satisfies ShotList;
