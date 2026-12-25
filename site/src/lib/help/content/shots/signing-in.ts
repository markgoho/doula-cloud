import type { ShotList, Step } from '../../shots.js';

const TYPE_AND_SIGN_IN: readonly Step[] = [
	{ fill: { label: 'Email address' }, with: '{email}' },
	{ fill: { label: 'Password' }, with: '{password}' },
	{ press: { role: 'button', name: 'Sign in' } }
];

export default {
	page: 'signing-in',
	shots: [
		{ name: 'sign-in', reader: 'work-alone', signIn: 'nobody', path: '/login', crop: { to: [{ role: 'heading', name: 'Sign in' }, { role: 'link', name: 'Client sign in' }] } },
		{
			name: 'code',
			reader: 'work-alone',
			signIn: 'nobody',
			typedBy: { practice: 'two-factor-owner', person: 'Maya Okonkwo' },
			path: '/login',
			steps: TYPE_AND_SIGN_IN,
			crop: { to: [{ role: 'heading', name: 'Sign in' }, { role: 'link', name: 'Use a recovery code' }] }
		},
		{ name: 'new-password', reader: 'work-alone', signIn: 'nobody', path: '/reset-password#token=one-time&email=maya.okonkwo%40people.doula.cloud', crop: { to: [{ role: 'heading', name: 'Reset your password' }, { role: 'button', name: 'Reset password' }] } },
		{ name: 'recovery-code', reader: 'work-alone', signIn: 'nobody', path: '/recovery-code', crop: { to: [{ role: 'heading', name: 'Use a recovery code' }, { role: 'button', name: 'Continue' }] } }
	]
} satisfies ShotList;
