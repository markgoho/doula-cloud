import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/credits',
	shots: [
		{
			name: 'credits',
			reader: 'work-alone',
			signIn: { practice: 'card-payments' },
			path: 'settings/credits',
			crop: { to: [{ role: 'heading', name: 'History' }, { css: '.history > li', nth: 6 }] }
		}
	]
} satisfies ShotList;
