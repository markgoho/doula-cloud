import type { BarGap } from '#lib/onCallBar.js';

export function coveredGap(id: string, day: string, next: string, coveringStaffId: string, coveringStaffName: string): BarGap {
	return {
		id,
		staffId: 'maya',
		startsAt: `${day}T05:00:00Z`,
		endsAt: `${next}T05:00:00Z`,
		coveringStaffId,
		coveringStaffName
	};
}
