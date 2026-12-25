import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/activity',
	shots: [
		{
			name: 'activity',
			eachReader: ['work-alone', 'run-a-team', 'on-a-team'],
			path: 'activity',
			crop: { to: [{ role: 'heading', name: 'Activity' }, { css: '.days li', nth: 3 }] }
		},
		{ name: 'activity-contractor', reader: 'contractor', path: 'activity', crop: { to: [{ role: 'heading', name: 'Activity' }, { css: '.days' }], padding: 8 } }
	]
} satisfies ShotList;
