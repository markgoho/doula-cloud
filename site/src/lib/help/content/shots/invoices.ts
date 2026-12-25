import type { ShotList } from '../../shots.js';

// A doula who works alone, with Invoices paid and open: the usual work-alone Practice has none.
const SOLO = { practice: 'solo-practice' } as const;
const INVOICES = 'engagements/{engagement}#invoices';
const RECORD = { role: 'button', name: 'Record payment' } as const;
// On a phone a number is as wide as a word, so each one sits beside what it points at.
const OWED_BESIDE = { x: 190, y: -20 };
const RECORD_BESIDE = { x: -48 };
const RECORD_CROP = { to: [{ role: 'heading', name: 'Record payment' }, { role: 'button', name: 'Continue' }], padding: 10 } as const;

export default {
	page: 'invoices',
	shots: [
		{
			name: 'screen',
			eachReader: ['work-alone'],
			signIn: SOLO,
			path: 'invoices',
			markers: [
				{ part: 'who-owes-what', at: { role: 'heading', name: 'Owed' }, nudge: OWED_BESIDE },
				{ part: 'record-a-payment', at: RECORD, nudge: RECORD_BESIDE }
			]
		},
		{
			// A long list: its first screenful.
			name: 'screen',
			eachReader: ['run-a-team', 'on-a-team'],
			path: 'invoices',
			height: 900,
			markers: [
				{ part: 'who-owes-what', at: { role: 'heading', name: 'Overdue' }, nudge: OWED_BESIDE },
				// Low enough to be clear of the search box beside it.
				{ part: 'record-a-payment', at: RECORD, nudge: { x: -45, y: 40 }, readers: ['run-a-team'] }
			]
		},
		{ name: 'payment-work-alone', reader: 'work-alone', signIn: SOLO, path: 'invoices', width: 1280, steps: [{ press: RECORD }], crop: RECORD_CROP },
		{ name: 'payment-run-a-team', reader: 'run-a-team', path: 'invoices', width: 1280, height: 900, steps: [{ press: RECORD }], crop: RECORD_CROP },
		{
			name: 'create',
			reader: 'on-a-team',
			client: 'Imani Brooks',
			path: INVOICES,
			steps: [{ press: { role: 'button', name: 'Change when this Invoice is due and how much it bills' } }],
			crop: { to: [{ role: 'heading', name: 'Invoices' }, { role: 'button', name: 'Cancel' }], padding: 12 }
		},
		{
			name: 'schedule',
			reader: 'run-a-team',
			client: 'Imani Brooks',
			path: 'engagements/{engagement}/payment-schedule',
			steps: [{ fill: { label: 'Number of equal Invoices (optional)' }, with: '2' }, { press: { role: 'button', name: 'Fill in equal amounts' } }],
			crop: { to: [{ role: 'heading', name: 'Set up a payment schedule' }, { css: 'section.part', nth: 0 }], padding: 8 }
		},
		{
			name: 'one-invoice',
			reader: 'work-alone',
			signIn: SOLO,
			client: 'Elena Marchetti',
			path: INVOICES,
			steps: [{ press: { role: 'button', name: 'More acts, INV-0004' } }],
			width: 640,
			crop: { to: { css: 'article.invoice', nth: 0 }, padding: 6 }
		}
	]
} satisfies ShotList;
