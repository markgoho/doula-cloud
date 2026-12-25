import type { ShotList } from '../../shots.js';

// The empty right end of a row, clear of its words at 320px too.
const RIGHT_END = { x: 278 };
// The settings of an Owner or an Admin are a row or two apart, too close for a number on each, so the first of each group has one.
const FIRST_OF_EACH_GROUP = [
	{ part: 'change-a-setting', at: { role: 'button', name: 'Save' } },
	{ part: 'practice', at: { css: 'a.row', nth: 0 }, nudge: RIGHT_END },
	{ part: 'care', at: { role: 'link', name: 'Practice questions', isPartial: true }, nudge: RIGHT_END },
	{ part: 'getting-paid', at: { role: 'link', name: 'Stripe and invoices', isPartial: true }, nudge: RIGHT_END },
	{ part: 'insurance', at: { role: 'link', name: 'Billing details', isPartial: true }, nudge: RIGHT_END },
	{ part: 'security', at: { role: 'link', name: 'Two-factor authentication', isPartial: true }, nudge: RIGHT_END },
	{ part: 'doulacloud-account', at: { css: 'a.row[href$="/credits"]' }, nudge: RIGHT_END }
] as const;

export default {
	page: 'settings',
	shots: [
		{ name: 'screen-work-alone', reader: 'work-alone', signIn: { practice: 'card-payments' }, path: 'settings', markers: FIRST_OF_EACH_GROUP },
		{ name: 'screen-run-a-team', reader: 'run-a-team', path: 'settings', markers: FIRST_OF_EACH_GROUP },
		{
			name: 'screen',
			eachReader: ['on-a-team', 'contractor'],
			path: 'settings',
			markers: [
				{ part: 'care', at: { css: 'a.row[href$="/plan-templates"]' }, nudge: RIGHT_END },
				{ part: 'doulacloud-account', at: { role: 'link', name: 'Activity' }, nudge: RIGHT_END }
			]
		}
	]
} satisfies ShotList;
