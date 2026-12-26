import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/payments',
	shots: [
		{
			name: 'payments',
			reader: 'work-alone',
			signIn: { practice: 'card-payments' },
			path: 'settings/payments',
			crop: { to: [{ role: 'heading', name: 'Stripe and invoices' }, { css: '.setting dl' }] }
		}
	]
} satisfies ShotList;
