import type { ShotList } from '../../shots.js';

const CURRENT = { role: 'link', name: 'Current' } as const;
const ADD_A_CLIENT = { role: 'link', name: 'Add a Client' } as const;

export default {
	page: 'clients',
	shots: [
		{
			name: 'screen',
			eachReader: ['work-alone'],
			signIn: { practice: 'solo-practice' },
			path: 'clients',
			markers: [
				{ part: 'find-a-client', at: CURRENT },
				{ part: 'the-cards', at: { role: 'heading', name: 'On call now' } },
				{ part: 'add-a-client', at: ADD_A_CLIENT },
				{ part: 'download-the-list', at: { role: 'button', name: 'Download CSV' }, nudge: { x: 164 } }
			]
		},
		{
			name: 'screen',
			eachReader: ['run-a-team'],
			path: 'clients',
			height: 1000,
			markers: [
				{ part: 'find-a-client', at: CURRENT },
				{ part: 'the-cards', at: { role: 'heading', name: 'On call now' } },
				{ part: 'add-a-client', at: ADD_A_CLIENT },
				{ part: 'download-the-list', at: { role: 'button', name: 'Download CSV' }, nudge: { x: 164 } }
			]
		},
		{
			name: 'screen',
			eachReader: ['on-a-team'],
			path: 'clients?mine=true',
			height: 965,
			markers: [
				{ part: 'find-a-client', at: CURRENT },
				{ part: 'the-cards', at: { role: 'heading', name: 'On call now' } },
				{ part: 'add-a-client', at: ADD_A_CLIENT }
			]
		},
		{
			name: 'screen',
			eachReader: ['contractor'],
			path: 'clients',
			markers: [
				{ part: 'find-a-client', at: CURRENT },
				{ part: 'the-cards', at: { role: 'heading', name: 'On call now' } }
			]
		},
		{
			name: 'cards-work-alone',
			reader: 'work-alone',
			signIn: { practice: 'solo-practice' },
			path: 'clients',
			crop: { to: [{ role: 'heading', name: 'Due later' }, { css: '.group:nth-of-type(2) .cards > li', nth: 1 }], padding: 10 }
		},
		{ name: 'cards-run-a-team', reader: 'run-a-team', path: 'clients', crop: { to: [{ role: 'heading', name: 'On call now' }, { css: '.group:first-of-type .cards > li', nth: 1 }], padding: 10 } },
		{ name: 'cards-on-a-team', reader: 'on-a-team', path: 'clients?mine=true', crop: { to: [{ role: 'heading', name: 'On call now' }, { css: '.group:first-of-type .cards > li', nth: 0 }], padding: 10 } },
		{ name: 'cards-contractor', reader: 'contractor', path: 'clients', crop: { to: { css: '.groups' } } },
		{ name: 'add', reader: 'run-a-team', path: 'clients/new/name', crop: { to: [{ role: 'heading', name: 'Add a Client' }, { role: 'button', name: 'Save and continue' }] } }
	]
} satisfies ShotList;
