import type { ShotList } from '../../../shots.js';

export default {
	page: 'settings/rates',
	shots: [
		{ name: 'rates', reader: 'run-a-team', path: 'settings/rates', crop: { to: [{ role: 'heading', name: 'Rates' }, { role: 'button', name: 'Save' }] } }
	]
} satisfies ShotList;
