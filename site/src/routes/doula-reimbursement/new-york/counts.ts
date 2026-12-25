import { scaleOf, type DatedCount } from '../graphScale.js';

/**
 * Every dated count of doulas enrolled in New York Medicaid that the state
 * published and we found, oldest first. Where each was read is in
 * docs/copy/doula-reimbursement-new-york.md.
 */
export interface EnrolledCount extends DatedCount {
	source: 'Senate testimony' | 'Meeting slides' | 'Doula directory';
}

const testimony = (date: string, doulas: number): EnrolledCount => ({ date, doulas, source: 'Senate testimony' });
const slides = (date: string, doulas: number): EnrolledCount => ({ date, doulas, source: 'Meeting slides' });
const directory = (date: string, doulas: number): EnrolledCount => ({ date, doulas, source: 'Doula directory' });

// The Erie County pilot alone, so no line joins it to the rest.
export const pilotCount = testimony('2023-03-07', 37);

export const slideCounts: EnrolledCount[] = [
	slides('2024-04-09', 57),
	slides('2024-05-14', 66),
	slides('2024-06-07', 74),
	slides('2024-07-05', 88),
	slides('2024-07-31', 103),
	slides('2024-08-31', 115),
	slides('2024-09-30', 132),
	slides('2024-10-31', 145),
	slides('2024-11-30', 159),
	slides('2024-12-31', 167),
	slides('2025-01-31', 172),
	slides('2025-02-28', 141),
	slides('2025-03-31', 185),
	slides('2025-04-30', 214),
	slides('2025-07-31', 277),
	slides('2025-11-25', 341)
];

export const directoryCounts: EnrolledCount[] = [
	directory('2026-09-18', 449),
	directory('2026-10-01', 451),
	directory('2026-12-04', 461),
	directory('2026-12-18', 473)
];

export const allCounts: EnrolledCount[] = [pilotCount, ...slideCounts, ...directoryCounts];

export const CEILING = 500;

export const scale = scaleOf('2023-01-01', '2027-02-01', CEILING);
