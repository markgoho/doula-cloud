import type { ShotList } from '../../shots.js';

export default {
	page: 'invoices',
	shots: [{ name: 'screen', eachReader: ['work-alone', 'run-a-team', 'on-a-team'], path: 'invoices' }]
} satisfies ShotList;
