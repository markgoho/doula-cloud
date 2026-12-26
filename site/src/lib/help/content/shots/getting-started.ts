import type { ShotList, Step } from '../../shots.js';

const signUpAs = (first: string, last: string, email: string, practice: string): readonly Step[] => [
	{ fill: { label: 'First name' }, with: first },
	{ fill: { label: 'Last name' }, with: last },
	{ fill: { label: 'Email address' }, with: email },
	{ fill: { label: 'Password' }, with: 'three geese by the lantern' },
	{ press: { role: 'button', name: 'Continue' } },
	{ fill: { label: 'What is your Practice called? (optional)' }, with: practice },
	{ press: { role: 'button', name: 'Continue' } },
	{ choose: 'New York', from: { role: 'group', name: 'Which state do you work from?' } },
	{ press: { role: 'button', name: 'Continue' } }
];

export default {
	page: 'getting-started',
	shots: [
		{
			name: 'check-work-alone',
			reader: 'work-alone',
			signIn: 'nobody',
			path: '/signup',
			steps: signUpAs('Maya', 'Okonkwo', 'maya.okonkwo@people.doula.cloud', 'Okonkwo Birth Support'),
			crop: { to: [{ text: 'Set up your Practice' }, { role: 'button', name: 'Create your Practice' }] }
		},
		{
			name: 'check-run-a-team',
			reader: 'run-a-team',
			signIn: 'nobody',
			path: '/signup',
			steps: signUpAs('Renata', 'Alvarez', 'renata.alvarez@people.doula.cloud', 'Lantern Street Doulas'),
			crop: { to: [{ text: 'Set up your Practice' }, { role: 'button', name: 'Create your Practice' }] }
		},
		{
			name: 'first-overview',
			reader: 'work-alone',
			signIn: { practice: 'fresh-practice' },
			path: '',
			crop: { to: [{ role: 'heading', name: 'Overview' }, { role: 'link', name: 'Add your first Client' }, { text: 'Free, birth or postpartum' }] }
		},
		{
			name: 'join',
			reader: 'on-a-team',
			signIn: 'nobody',
			invitedBy: 'new-doula-invited',
			path: '/accept-invite#token={invitation}',
			crop: { to: [{ role: 'heading', name: 'Join Lantern Street Doulas' }, { role: 'button', name: 'Accept invite' }] }
		}
	]
} satisfies ShotList;
