import type { Marker, ShotList, Step } from '../../shots.js';

const open = (row: string): readonly Step[] => [{ press: { role: 'link', name: row, isPartial: true, within: { role: 'region', name: 'Needs you' } } }];

// To the right of the heading, so that on a phone the number leaves the heading and the menu readable. Notifications starts further in, with a long line close under it.
const heading = (part: string, name: string): Marker => ({ part, at: { role: 'heading', name }, nudge: name === 'Notifications' ? { x: 291, y: -38 } : { x: 311 } });

export default {
	page: 'overview',
	shots: [
		{
			name: 'screen-work-alone',
			reader: 'work-alone',
			signIn: { practice: 'solo-practice' },
			path: '',
			markers: [heading('tonight', 'On call now'), heading('needs-you', 'Needs you'), heading('notifications', 'Notifications'), heading('visits', 'Visits')]
		},
		{
			name: 'screen',
			eachReader: ['run-a-team', 'on-a-team', 'contractor'],
			path: '',
			markers: [
				{ ...heading('tonight', 'Tonight'), readers: ['run-a-team'] },
				heading('needs-you', 'Needs you'),
				{ ...heading('on-call-now', 'On call now'), readers: ['on-a-team'] },
				heading('notifications', 'Notifications'),
				{ ...heading('needs-a-doula', 'Needs a Doula'), readers: ['run-a-team'] },
				heading('visits', 'Visits'),
				{ ...heading('your-requests', 'Your requests'), readers: ['on-a-team'] }
			]
		},
		{
			name: 'tonight',
			reader: 'run-a-team',
			path: '',
			crop: {
				to: [
					{ role: 'heading', name: 'Tonight' },
					{ role: 'listitem', within: { role: 'region', name: 'Tonight' }, nth: 2 }
				],
				padding: 6
			}
		},
		{
			name: 'contract',
			reader: 'work-alone',
			signIn: { practice: 'solo-practice' },
			path: '',
			steps: open('Aisha Rahman'),
			crop: { to: [{ css: '.panel .header' }, { role: 'button', name: 'Remind Aisha' }, { role: 'link', name: 'Open contract' }] }
		},
		{
			name: 'invoice',
			reader: 'run-a-team',
			path: '',
			steps: open('Alma Sutherland'),
			crop: { to: [{ css: '.panel .header' }, { role: 'button', name: 'Record payment' }, { role: 'link', name: 'Open record' }] }
		},
		{
			name: 'messages',
			reader: 'on-a-team',
			path: '',
			steps: open('Millie Boyd'),
			crop: { to: [{ css: '.panel .header' }, { role: 'heading', name: 'Messages' }, { role: 'button', name: 'Send' }] }
		},
		{
			name: 'contract-contractor',
			reader: 'contractor',
			path: '',
			steps: open('Reese Bishop'),
			crop: { to: [{ css: '.panel .header' }, { role: 'button', name: 'Remind Reese' }, { role: 'link', name: 'Open contract' }] }
		}
	]
} satisfies ShotList;
