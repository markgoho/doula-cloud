import type { ShotList } from '../../shots.js';

// A doula who works alone, with Contracts sent and signed: the usual work-alone Practice has none.
const SOLO = { practice: 'solo-practice' } as const;
const CONTRACT = 'engagements/{engagement}#contract';
// Right of the heading and under the button: on a phone a number is as wide as a word.
const PAST_HEADING = { x: 250, y: -25 };
const NOT_SIGNED = { part: 'where-each-one-is', at: { role: 'heading', name: 'Not signed' }, nudge: PAST_HEADING } as const;
const REMINDER = { part: 'send-a-reminder', at: { role: 'button', name: 'Send a reminder' }, nudge: { x: 85, y: 105 } } as const;

export default {
	page: 'contracts',
	shots: [
		{ name: 'screen', eachReader: ['work-alone'], signIn: SOLO, path: 'contracts', markers: [NOT_SIGNED, REMINDER] },
		{
			// A long list: its first screenful.
			name: 'screen',
			eachReader: ['run-a-team'],
			path: 'contracts',
			height: 900,
			markers: [{ part: 'to-decide', at: { role: 'heading', name: '3 to decide' }, nudge: PAST_HEADING }, NOT_SIGNED]
		},
		// The menu opens an employed doula's Contracts on that doula's own Clients. It stops above the signed ones, where a Client after a loss is.
		{ name: 'screen', eachReader: ['on-a-team'], path: 'contracts?mine=true', width: 1280, crop: { to: { css: 'body' }, padding: 0, height: 408 }, markers: [NOT_SIGNED, { ...REMINDER, at: { role: 'button', name: 'Remind again Mar 3' }, nudge: { x: 85, y: 75 } }] },
		{ name: 'screen', eachReader: ['contractor'], path: 'contracts', markers: [NOT_SIGNED, REMINDER] },
		{
			name: 'to-decide',
			reader: 'run-a-team',
			path: 'contracts',
			width: 1100,
			height: 900,
			crop: { to: [{ role: 'heading', name: 'Quinn Bishop' }, { role: 'button', name: 'Decline' }, { text: 'This Contract was made for the wrong Quinn by mistake. Please void it.' }], padding: 8 }
		},
		{
			name: 'sent',
			eachReader: ['work-alone'],
			signIn: SOLO,
			client: 'Aisha Rahman',
			path: CONTRACT,
			crop: { to: [{ role: 'heading', name: 'Contract' }, { role: 'button', name: 'Read the Contract text' }], padding: 12 }
		},
		{
			name: 'draft',
			reader: 'run-a-team',
			client: 'June Okonkwo',
			path: CONTRACT,
			crop: { to: [{ role: 'heading', name: 'Contract' }, { role: 'button', name: 'Read the Contract text' }], padding: 12 }
		},
		{
			name: 'sent',
			eachReader: ['contractor'],
			client: 'Reese Bishop',
			path: CONTRACT,
			crop: { to: [{ role: 'heading', name: "The Client's Contract" }, { role: 'button', name: 'Read the Client’s Contract text' }], padding: 12 }
		},
		{
			name: 'ask',
			reader: 'contractor',
			client: 'Morgan Grier',
			path: CONTRACT,
			steps: [{ press: { role: 'button', name: 'Ask an Owner or Admin to void this Contract' } }],
			crop: { to: { css: '.confirm' }, padding: 12 }
		}
	]
} satisfies ShotList;
