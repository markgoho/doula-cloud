import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/contract-template',
	shots: [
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
			crop: { to: [{ role: 'heading', name: 'Contract' }, { role: 'button', name: 'Add a section' }] }
		},
		{
			name: 'contract-terms',
			eachReader: ['on-a-team', 'contractor'],
			path: 'settings/contract-template',
			crop: { to: [{ role: 'heading', name: 'Contract' }, { role: 'heading', name: 'Price' }], height: 420 }
		}
	]
} satisfies ShotList;
