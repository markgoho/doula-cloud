import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/care-length',
	shots: [
		{
			name: 'weeks',
			reader: 'run-a-team',
			path: 'settings/care-length',
			crop: { to: [{ role: 'heading', name: 'Length of care' }, { role: 'button', name: 'Save' }] }
		}
	]
} satisfies ShotList;
