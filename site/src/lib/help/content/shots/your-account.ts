import type { ShotList } from '../../shots.js';

// Clear of the first letters, at 320px too.
const LEFT = { x: -65 } as const;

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
				{ part: 'where-you-work', at: { text: 'Where you work' }, nudge: LEFT },
				{ part: 'npi-and-certification', at: { text: 'NPI', nth: 0 }, nudge: LEFT },
				{ part: 'phone-number', at: { text: 'Phone number' }, nudge: LEFT },
				{ part: 'email-address', at: { text: 'Email address' }, nudge: LEFT },
				{ part: 'two-factor', at: { text: 'Two-factor authentication' }, nudge: LEFT },
				{ part: 'notifications', at: { text: 'Notifications on this device' }, nudge: { ...LEFT, y: 12 } },
				{ part: 'recovery-codes', at: { role: 'heading', name: 'Recovery codes' }, nudge: { x: -40 } },
				{ part: 'delete-your-account', at: { role: 'heading', name: 'Delete your account' }, nudge: { x: -40 } }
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
