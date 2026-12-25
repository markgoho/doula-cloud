import type { ShotList } from '../../shots.js';

export default {
	page: 'your-account',
	shots: [
		{
			name: 'screen',
			reader: 'work-alone',
			// The only person with every part of the screen: one Owner, with two-factor authentication on.
			signIn: { practice: 'two-factor-owner' },
			path: '/account',
			markers: [
				{ part: 'picture-and-name', at: { role: 'button', name: 'Add a picture' }, nudge: { x: -140 } },
				{ part: 'where-you-work', at: { text: 'Where you work' }, nudge: { x: -40 } },
				{ part: 'npi-and-certification', at: { text: 'NPI', nth: 0 }, nudge: { x: -40 } },
				{ part: 'email-address', at: { text: 'Email address' }, nudge: { x: -40 } },
				{ part: 'two-factor', at: { text: 'Two-factor authentication' }, nudge: { x: -40 } },
				{ part: 'notifications', at: { text: 'Notifications on this device' }, nudge: { x: -40, y: 10 } },
				{ part: 'recovery-codes', at: { role: 'heading', name: 'Recovery codes' }, nudge: { x: -40 } },
				{ part: 'delete-your-login', at: { role: 'heading', name: 'Delete your login' }, nudge: { x: -40 } }
			]
		},
		{
			name: 'set-up',
			reader: 'on-a-team',
			typedBy: { practice: 'demo', person: 'Priya Raman' },
			path: '/mfa/enroll',
			steps: [{ fill: { label: 'Password' }, with: '{password}' }, { press: { role: 'button', name: 'Continue' } }],
			crop: {
				to: [
					{ role: 'heading', name: 'Set up two-factor authentication' },
					{ role: 'img', name: 'QR code for setting up two-factor', isPartial: true }
				]
			}
		}
	]
} satisfies ShotList;
