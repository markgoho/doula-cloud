import type { ShotList } from '../../shots.js';

export default {
	page: 'on-call',
	shots: [{ name: 'screen', eachReader: ['work-alone', 'run-a-team', 'on-a-team', 'contractor'], path: 'on-call' }]
} satisfies ShotList;
