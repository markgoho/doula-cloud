import type { ShotList } from '../../shots.js';

// The contractor with an Offer to answer. Lena has none waiting.
const FERN = { practice: 'demo', person: 'Fern Okada' } as const;

export default {
	page: 'offers',
	shots: [
		{
			name: 'screen',
			eachReader: ['run-a-team', 'on-a-team'],
			path: 'offers',
			markers: [
				{ part: 'waiting', at: { role: 'heading', name: 'Waiting for an answer' }, readers: ['run-a-team'], nudge: { x: 350 } },
				{ part: 'to-answer', at: { text: 'You have no offers.' }, readers: ['on-a-team'], nudge: { x: -72 } }
			]
		},
		{
			name: 'screen',
			eachReader: ['contractor'],
			signIn: FERN,
			path: 'offers',
			markers: [
				{ part: 'to-answer', at: { role: 'heading', name: 'To answer' }, nudge: { x: 215 } },
				{ part: 'closed', at: { role: 'heading', name: 'Closed' }, nudge: { x: 215 } }
			]
		},
		{
			name: 'waiting',
			reader: 'run-a-team',
			path: 'offers',
			crop: { to: { role: 'region', name: 'Waiting for an answer' } }
		},
		{
			name: 'send',
			reader: 'run-a-team',
			path: 'engagements/{engagement}#offers',
			client: 'Casey Estrada',
			steps: [
				{ press: { role: 'button', name: 'Offer to a Doula' } },
				{ press: { role: 'radio', name: 'Someone already at this Practice' } },
				{ choose: 'Trish Halvorsen', from: { role: 'group', name: 'Doula' } }
			],
			crop: { to: [{ role: 'heading', name: 'Offer to a Doula' }, { role: 'button', name: 'Send Offer' }], padding: 12 }
		},
		{
			name: 'sent',
			reader: 'run-a-team',
			path: 'engagements/{engagement}#offers',
			client: 'Tamsin Reyes',
			crop: { to: { css: 'li.card', nth: 0 }, padding: 0 }
		},
		{
			name: 'to-answer',
			reader: 'contractor',
			signIn: FERN,
			path: 'offers',
			crop: { to: { role: 'region', name: 'To answer' } }
		},
		{
			name: 'your-work',
			reader: 'contractor',
			path: 'offers',
			steps: [{ press: { text: 'Morgan Grier' } }],
			crop: { to: { role: 'region', name: 'Your work' } }
		}
	]
} satisfies ShotList;
