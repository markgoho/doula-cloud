import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/blocked-addresses',
	shots: [
		{
			name: 'blocked',
			reader: 'run-a-team',
			path: 'settings/blocked-addresses',
			crop: { to: [{ text: 'Why it stopped' }, { role: 'button', name: 'Unblock', isPartial: true }] }
		}
	]
} satisfies ShotList;
