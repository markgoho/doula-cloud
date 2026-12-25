import type { ShotList, SignIn, Step } from '../../shots.js';

// A doula who works alone, with Visits booked: the usual work-alone Practice has births on call and no Visits.
const SOLO: SignIn = { practice: 'solo-practice' };
const ADD_A_VISIT: Step = { press: { role: 'button', name: 'Add a Visit' } };
const ADDED_AT: readonly Step[] = [
	{ fill: { label: 'Day' }, with: '2027-03-10' },
	{ fill: { label: 'Time' }, with: '10:00' },
	{ fill: { label: 'End time (optional)' }, with: '11:30' }
];
const ADD_CROP = { to: [{ role: 'heading', name: 'Add a Visit' }, { role: 'button', name: 'Add a Visit', within: { role: 'dialog' } }], padding: 10 } as const;
// On a phone a number is as wide as a word, so each one sits beside what it points at.
const REQUESTS = { part: 'visit-requests', at: { role: 'heading', name: 'Visit requests' }, nudge: { x: 270, y: 4 } } as const;
// Past the last card of the row.
const today = (name: string, x = 425) => ({ part: 'today', at: { role: 'heading', name }, nudge: { x, y: 60 } });
// Past the last menu of the bar, which is as long as the menus the reader has.
const calendar = (x: number) => ({ part: 'calendar', at: { role: 'group', name: 'Dates shown' }, nudge: { x } });
const ADD = { part: 'add-a-visit', at: { role: 'button', name: 'Add a Visit', nth: 0 }, nudge: { x: 210 } } as const;
// Just under a Visit with nothing below it, so the number covers no words.
const openAVisit = (day: string) => ({ part: 'open-a-visit', at: { css: `td[data-day="${day}"] .chip`, nth: 0 }, nudge: { x: 80, y: 75 } });

export default {
	page: 'schedule',
	shots: [
		{
			name: 'screen',
			eachReader: ['work-alone'],
			signIn: SOLO,
			path: 'schedule',
			markers: [today('Next'), openAVisit('2027-03-08'), calendar(740), ADD]
		},
		{
			name: 'screen',
			eachReader: ['run-a-team'],
			path: 'schedule',
			markers: [REQUESTS, today('Today', 605), openAVisit('2027-03-14'), calendar(890), ADD]
		},
		{
			// The menu opens an employed doula's Schedule on that doula's own Visits.
			name: 'screen',
			eachReader: ['on-a-team'],
			path: 'schedule?mine=true',
			markers: [REQUESTS, today('Next'), openAVisit('2027-03-09'), calendar(850), ADD]
		},
		{ name: 'screen', eachReader: ['contractor'], path: 'schedule', markers: [today('Next'), openAVisit('2027-03-09'), calendar(590), ADD] },
		{ name: 'request', reader: 'on-a-team', path: 'schedule?mine=true', crop: { to: { css: '.requests li', nth: 0 }, padding: 6 } },
		{
			name: 'phone',
			eachReader: ['work-alone'],
			signIn: SOLO,
			path: 'schedule?view=month',
			isPhone: true,
			steps: [{ press: { css: 'td[data-day="2027-03-04"] .show' } }],
			crop: { to: [{ css: '.view .calendar' }, { css: 'div.picked' }] }
		},
		{
			name: 'phone',
			eachReader: ['run-a-team', 'contractor'],
			path: 'schedule?view=month',
			isPhone: true,
			steps: [{ press: { css: 'td[data-day="2027-03-09"] .show' } }],
			crop: { to: [{ css: '.view .calendar' }, { css: 'div.picked' }] }
		},
		{
			name: 'phone',
			eachReader: ['on-a-team'],
			path: 'schedule?view=month&mine=true',
			isPhone: true,
			steps: [{ press: { css: 'td[data-day="2027-03-09"] .show' } }],
			crop: { to: [{ css: '.view .calendar' }, { css: 'div.picked' }] }
		},
		{
			name: 'visit-work-alone',
			reader: 'work-alone',
			signIn: SOLO,
			path: 'schedule?view=month',
			width: 1280,
			steps: [{ press: { css: 'td[data-day="2027-03-04"] .chip' } }],
			crop: { to: [{ css: 'dialog[open] .head' }, { css: 'dialog[open] .acts' }] }
		},
		{
			name: 'visit',
			eachReader: ['run-a-team', 'on-a-team', 'contractor'],
			path: 'schedule?view=month',
			width: 1280,
			steps: [{ press: { css: 'td[data-day="2027-03-09"] .chip', nth: 0 } }],
			crop: { to: [{ css: 'dialog[open] .head' }, { css: 'dialog[open] .acts' }] }
		},
		{
			name: 'add-work-alone',
			reader: 'work-alone',
			signIn: SOLO,
			path: 'schedule',
			steps: [ADD_A_VISIT, { press: { role: 'button', name: 'Elena', isPartial: true, within: { role: 'dialog' } } }, ...ADDED_AT],
			crop: ADD_CROP
		},
		{
			name: 'add',
			eachReader: ['run-a-team', 'on-a-team', 'contractor'],
			path: 'schedule',
			steps: [ADD_A_VISIT, { press: { role: 'button', name: 'Morgan Grier', isPartial: true, within: { role: 'dialog' } } }, ...ADDED_AT],
			crop: ADD_CROP
		}
	]
} satisfies ShotList;
