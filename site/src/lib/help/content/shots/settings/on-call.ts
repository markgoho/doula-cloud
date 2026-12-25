import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/on-call',
	shots: [
		{
			name: 'rule',
			reader: 'run-a-team',
			path: 'settings/on-call',
			crop: { to: [{ role: 'group', name: 'When on call starts' }, { label: 'On call changes over at' }] }
		}
	]
} satisfies ShotList;
