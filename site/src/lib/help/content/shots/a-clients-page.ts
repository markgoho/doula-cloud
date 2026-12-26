import type { ShotList, Target } from '../../shots.js';

const EDIT: Target = { role: 'button', name: "'s details", isPartial: true };
const NOTES: Target = { role: 'heading', name: 'Notes' };
const QUESTIONS: Target = { role: 'heading', name: 'Practice questions' };
const ACTIVITY: Target = { role: 'heading', name: 'Activity' };
const START: Target = { role: 'link', name: 'Add care' };
// The box of lines under Summary, not the tabs with the same names.
const SUMMARY = { css: '.rp-top > ul' } as const;
const PAGE = 'engagements/{engagement}';
const SOLO = { practice: 'solo-practice' } as const;
const OPEN_DETAILS = { press: EDIT } as const;

export default {
	page: 'a-clients-page',
	shots: [
		{
			name: 'screen',
			eachReader: ['work-alone'],
			signIn: SOLO,
			path: PAGE,
			client: 'Elena Marchetti',
			markers: [
				{ part: 'care', at: { role: 'link', name: 'Visits', isPartial: true, within: SUMMARY }, nudge: { x: 250 } },
				{ part: 'details', at: { role: 'heading', name: 'Details' }, nudge: { x: 250 } },
				{ part: 'add-care', at: START, nudge: { x: 205 } },
				{ part: 'notes', at: NOTES, nudge: { x: 250 } },
				{ part: 'practice-questions', at: QUESTIONS, nudge: { x: 385 } },
				{ part: 'latest', at: ACTIVITY, nudge: { x: 275 } }
			]
		},
		{
			name: 'screen',
			eachReader: ['run-a-team', 'on-a-team'],
			path: PAGE,
			client: 'Millie Boyd',
			markers: [
				{ part: 'care', at: { role: 'link', name: 'Visits', isPartial: true, within: SUMMARY }, nudge: { x: 250 } },
				{ part: 'details', at: { role: 'heading', name: 'Details' }, nudge: { x: 250 } },
				{ part: 'add-care', at: START, nudge: { x: 205 } },
				{ part: 'notes', at: NOTES, nudge: { x: 250 } },
				{ part: 'practice-questions', at: QUESTIONS, nudge: { x: 385 } },
				{ part: 'latest', at: ACTIVITY, nudge: { x: 275 } }
			]
		},
		{
			name: 'screen',
			eachReader: ['contractor'],
			path: PAGE,
			client: 'Morgan Grier',
			markers: [
				{ part: 'care', at: { role: 'link', name: 'Visits', isPartial: true, within: SUMMARY }, nudge: { x: 250 } },
				{ part: 'details', at: { role: 'heading', name: 'Details' }, nudge: { x: 250 } },
				{ part: 'notes', at: NOTES, nudge: { x: 250 } },
				{ part: 'practice-questions', at: QUESTIONS, nudge: { x: 385 } },
				{ part: 'latest', at: ACTIVITY, nudge: { x: 275 } }
			]
		},
		{
			name: 'sign-in',
			reader: 'work-alone',
			signIn: SOLO,
			path: PAGE,
			client: 'Leila Novak',
			steps: [OPEN_DETAILS],
			crop: { to: [{ text: 'How to reach Leila' }, { role: 'button', name: 'Send an invite' }] }
		},
		{ name: 'start', reader: 'run-a-team', path: 'clients/{client}/engagement-requests/new', client: 'Millie Boyd', crop: { to: [{ text: 'Kind of care' }, { role: 'link', name: 'Cancel' }] } },
		{ name: 'start-on-a-team', reader: 'on-a-team', path: 'clients/{client}/engagement-requests/new', client: 'Millie Boyd', crop: { to: [{ text: 'Kind of care' }, { role: 'link', name: 'Cancel' }] } },
		{
			name: 'start-work-alone',
			reader: 'work-alone',
			signIn: SOLO,
			path: 'clients/{client}/engagement-requests/new',
			client: 'Leila Novak',
			crop: { to: [{ text: 'Kind of care' }, { role: 'link', name: 'Cancel' }] }
		}
	]
} satisfies ShotList;
