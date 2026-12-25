import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/website',
	shots: [
		{
			name: 'website',
			reader: 'run-a-team',
			path: 'settings/website',
			steps: [{ press: { role: 'radio', name: 'Publish a page for me' } }],
			crop: { to: [{ text: 'How will Clients and Stripe find you online?' }, { role: 'button', name: 'Continue' }] }
		}
	]
} satisfies ShotList;
