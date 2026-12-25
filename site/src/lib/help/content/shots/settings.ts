import type { ShotList, Target } from '../../shots.js';

// The empty right end of a row, clear of its words at 320px too.
const RIGHT_END = { x: 278 };
// The settings of an Owner or an Admin are a row or two apart, too close for a number on each, so the first of each group has one.
const FIRST_OF_EACH_GROUP = [
	{ part: 'change-a-setting', at: { role: 'button', name: 'Save' } },
	{ part: 'name', at: { css: 'a.row', nth: 0 }, nudge: RIGHT_END },
	{ part: 'client-fields', at: { role: 'link', name: 'Practice questions', isPartial: true }, nudge: RIGHT_END },
	{ part: 'payments', at: { role: 'link', name: 'Stripe and invoices', isPartial: true }, nudge: RIGHT_END },
	{ part: 'billing-details', at: { role: 'link', name: 'Billing details', isPartial: true }, nudge: RIGHT_END },
	{ part: 'mfa', at: { role: 'link', name: 'Two-factor authentication', isPartial: true }, nudge: RIGHT_END },
	{ part: 'credits', at: { css: 'a.row[href$="/credits"]' }, nudge: RIGHT_END }
] as const;

const title = (name: string): Target => ({ role: 'heading', name });
const TWO_FACTOR = { practice: 'two-factor-owner' };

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
				{ part: 'care-plan', at: { css: 'a.row[href$="/plan-templates"]' }, nudge: RIGHT_END },
				{ part: 'birth-plan', at: { role: 'link', name: 'Birth Plan', isPartial: true }, nudge: { x: 170 } },
				{ part: 'contract-template', at: { css: 'a.row[href$="/contract-template"]' }, nudge: RIGHT_END },
				{ part: 'activity', at: { role: 'link', name: 'Activity' }, nudge: RIGHT_END }
			]
		},
		{
			name: 'website',
			reader: 'run-a-team',
			path: 'settings/website',
			steps: [{ press: { role: 'radio', name: 'Publish a page for me' } }],
			crop: { to: [{ text: 'How will Clients and Stripe find you online?' }, { role: 'button', name: 'Continue' }] }
		},
		{
			name: 'questions',
			reader: 'run-a-team',
			path: 'settings/client-fields',
			crop: { to: [title('Practice questions'), { role: 'link', name: 'Who will be at the birth', isPartial: true }] }
		},
		{
			name: 'add-a-question',
			reader: 'run-a-team',
			path: 'settings/client-fields',
			steps: [
				{ press: { role: 'link', name: 'Add a question' } },
				{ fill: { label: 'Question' }, with: 'How did you find this Practice?' },
				{ choose: 'Choose one', from: { label: 'Kind of answer' } }
			],
			crop: { to: [title('Add a question'), { role: 'button', name: 'Save question' }] }
		},
		{
			name: 'care-plan',
			eachReader: ['on-a-team', 'contractor'],
			path: 'settings/plan-templates',
			crop: { to: [title('Care Plan'), { text: 'Long answer', nth: 1 }] }
		},
		{
			name: 'contract-start',
			reader: 'run-a-team',
			path: 'settings/contract-template',
			steps: [{ press: { role: 'button', name: 'Continue' } }],
			// A long list: its first five.
			crop: { to: [{ text: 'What should your Contract cover?' }, { role: 'button', name: 'Continue' }], height: 597 }
		},
		{
			name: 'contract-edit',
			reader: 'run-a-team',
			path: 'settings/contract-template',
			steps: [{ press: { role: 'button', name: 'Use the starting terms' } }],
			crop: { to: [title('Contract'), { role: 'button', name: 'Add a section' }] }
		},
		{
			name: 'contract-terms',
			eachReader: ['on-a-team', 'contractor'],
			path: 'settings/contract-template',
			crop: { to: [title('Contract'), title('Price')], height: 420 }
		},
		{
			name: 'payments',
			reader: 'work-alone',
			signIn: { practice: 'card-payments' },
			path: 'settings/payments',
			crop: { to: [title('Stripe and invoices'), { css: '.scope dl' }] }
		},
		{ name: 'rates', reader: 'run-a-team', path: 'settings/rates', crop: { to: [title('Rates'), { role: 'button', name: 'Save' }] } },
		{
			name: 'two-factor-work-alone',
			reader: 'work-alone',
			signIn: TWO_FACTOR,
			path: 'settings/mfa',
			crop: { to: [title('Two-factor authentication for all Staff'), { role: 'button', name: 'Require it for all Staff' }] }
		},
		{
			name: 'two-factor-run-a-team',
			reader: 'run-a-team',
			path: 'settings/mfa',
			crop: { to: [title('Two-factor authentication for all Staff'), { css: '.scope .info' }] }
		},
		{
			name: 'blocked',
			reader: 'run-a-team',
			path: 'settings/blocked-addresses',
			crop: { to: [{ text: 'Why it stopped' }, { role: 'button', name: 'Unblock', isPartial: true }] }
		},
		{
			name: 'credits',
			reader: 'work-alone',
			signIn: { practice: 'card-payments' },
			path: 'settings/credits',
			crop: { to: [title('History'), { css: '.history > li', nth: 6 }] }
		},
		{
			name: 'activity',
			eachReader: ['work-alone', 'run-a-team', 'on-a-team'],
			path: 'activity',
			crop: { to: [title('Activity'), { css: '.days li', nth: 3 }] }
		},
		{ name: 'activity-contractor', reader: 'contractor', path: 'activity', crop: { to: [title('Activity'), { css: '.days' }], padding: 8 } }
	]
} satisfies ShotList;
