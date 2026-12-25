import { scaleOf, type DatedCount } from '../graphScale.js';

/**
 * How many doulas were on the Louisiana Doula Registry after each of its board's meetings, and the
 * names on the newest list it posted. Where each was read: docs/copy/doula-reimbursement-states.md.
 */
export const first: DatedCount = { date: '2025-03-12', doulas: 78 };
export const latest: DatedCount = { date: '2026-11-18', doulas: 185 };

export const counts: DatedCount[] = [
	first,
	{ date: '2025-05-14', doulas: 92 },
	{ date: '2025-07-23', doulas: 104 },
	{ date: '2025-09-10', doulas: 115 },
	{ date: '2025-11-06', doulas: 125 },
	{ date: '2026-01-14', doulas: 136 },
	{ date: '2026-04-24', doulas: 151 },
	{ date: '2026-07-15', doulas: 160 },
	latest
];

export const scale = scaleOf('2025-01-01', '2027-01-01', 250);
