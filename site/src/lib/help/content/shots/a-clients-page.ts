import type { ShotList, Target } from '../../shots.js';

const EDIT: Target = { role: 'button', name: "'s details", isPartial: true };
const CARE: Target = { role: 'heading', name: 'Care' };
const NOTES: Target = { role: 'heading', name: 'Notes' };
const QUESTIONS: Target = { role: 'heading', name: 'Practice questions' };
const LATEST: Target = { role: 'heading', name: 'Latest' };
const START: Target = { role: 'link', name: 'Start new work' };
const SOLO = { practice: 'solo-practice' } as const;
const OPEN_DETAILS = { press: EDIT } as const;

export default {
	page: 'a-clients-page',
	shots: [
		{
			name: 'screen',
			eachReader: ['work-alone'],
			signIn: SOLO,
			path: 'clients/{client}',
			client: 'Elena Marchetti',
			markers: [
				{ part: 'details', at: EDIT, nudge: { x: 62 } },
				{ part: 'care', at: CARE },
				{ part: 'start-new-work', at: START, nudge: { x: 205 } },
				{ part: 'notes', at: NOTES },
				{ part: 'practice-questions', at: QUESTIONS },
				{ part: 'latest', at: LATEST }
			]
		},
		{
			name: 'screen',
			eachReader: ['run-a-team', 'on-a-team'],
			path: 'clients/{client}',
			client: 'Millie Boyd',
			markers: [
				{ part: 'details', at: EDIT, nudge: { x: 62 } },
				{ part: 'care', at: CARE },
				{ part: 'start-new-work', at: START, nudge: { x: 205 } },
				{ part: 'notes', at: NOTES },
				{ part: 'practice-questions', at: QUESTIONS },
				{ part: 'latest', at: LATEST }
			]
		},
		{
			name: 'screen',
			eachReader: ['contractor'],
			path: 'clients/{client}',
			client: 'Morgan Grier',
			markers: [
				{ part: 'details', at: EDIT, nudge: { x: 62 } },
				{ part: 'care', at: CARE },
				{ part: 'notes', at: NOTES },
				{ part: 'practice-questions', at: QUESTIONS },
				{ part: 'latest', at: LATEST }
			]
		},
		{
			name: 'sign-in',
			reader: 'work-alone',
			signIn: SOLO,
			path: 'clients/{client}',
			client: 'Leila Novak',
			steps: [OPEN_DETAILS],
			crop: { to: [{ text: 'How to reach Leila' }, { role: 'button', name: 'Send an invite' }] }
		},
		{ name: 'care-work-alone', reader: 'work-alone', signIn: SOLO, path: 'clients/{client}', client: 'Elena Marchetti', crop: { to: { css: 'article.card' } } },
		{ name: 'care', eachReader: ['run-a-team', 'on-a-team'], path: 'clients/{client}', client: 'Millie Boyd', crop: { to: { css: 'article.card' } } },
		{ name: 'care-contractor', reader: 'contractor', path: 'clients/{client}', client: 'Morgan Grier', crop: { to: { css: 'article.card' } } },
		{ name: 'start', reader: 'run-a-team', path: 'clients/{client}/engagement-requests/new', client: 'Millie Boyd', crop: { to: [{ text: 'Kind of work' }, { role: 'button', name: 'Start new work' }] } },
		{ name: 'start-on-a-team', reader: 'on-a-team', path: 'clients/{client}/engagement-requests/new', client: 'Millie Boyd', crop: { to: [{ text: 'Kind of work' }, { role: 'button', name: 'Ask to start new work' }] } },
		{
			name: 'start-work-alone',
			reader: 'work-alone',
			signIn: SOLO,
			path: 'clients/{client}/engagement-requests/new',
			client: 'Leila Novak',
			crop: { to: [{ text: 'Kind of work' }, { role: 'button', name: 'Start new work' }] }
		}
	]
} satisfies ShotList;
