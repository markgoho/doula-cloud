import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/care-plan',
	shots: [
		{
			name: 'care-plan',
			eachReader: ['on-a-team', 'contractor'],
			path: 'settings/plan-templates',
			crop: { to: [{ role: 'heading', name: 'Care Plan' }, { text: 'Long answer', nth: 1 }] }
		}
	]
} satisfies ShotList;
