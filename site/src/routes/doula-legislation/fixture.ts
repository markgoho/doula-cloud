import type { Snapshot, TrackedBill } from '#lib/legislation.js';

// A small snapshot in the shape scripts/legislation.ts writes, for the specs.

const session = { title: '2025-2026 General Assembly', yearStart: 2025, yearEnd: 2026, adjourned: false, special: false };

export function trackedBill(over: Partial<TrackedBill> & Pick<TrackedBill, 'id'>): TrackedBill {
	return {
		jurisdiction: 'NY',
		number: `S${over.id}`,
		session,
		title: 'Establishes a study regarding doula friendly work spaces; requires a report.',
		description: 'Establishes a study regarding doula friendly work spaces.',
		stage: 'passed-both-chambers',
		stageDate: '2026-06-02',
		lastAction: { date: '2026-12-04', action: 'DELIVERED TO GOVERNOR' },
		history: [
			{ date: '2026-06-02', action: 'PASSED ASSEMBLY' },
			{ date: '2026-12-04', action: 'DELIVERED TO GOVERNOR' }
		],
		historyCount: 2,
		sponsors: ['Samra Brouk (D)'],
		officialUrl: `https://www.nysenate.gov/legislation/bills/2025/S${over.id}`,
		legiscanUrl: `https://legiscan.com/NY/bill/S${over.id}/2025`,
		final: false,
		...over
	};
}

export const fixtureSnapshot: Snapshot = {
	checkedOn: '2026-12-14',
	source: {
		name: 'LegiScan',
		url: 'https://legiscan.com/',
		license: 'CC BY 4.0',
		licenseUrl: 'https://creativecommons.org/licenses/by/4.0/'
	},
	bills: [
		trackedBill({ id: 8622 }),
		trackedBill({
			id: 100,
			number: 'S100',
			title: 'Enacts the state budget for health.',
			description: 'Makes appropriations.',
			stage: 'law',
			lastAction: { date: '2026-04-20', action: 'SIGNED CHAP.57' }
		}),
		trackedBill({
			id: 7780,
			number: 'S7780A',
			session: { title: '2023-2024 General Assembly', yearStart: 2023, yearEnd: 2024, adjourned: true, special: false },
			stage: 'passed-one-chamber',
			final: true,
			// eslint-disable-next-line unicorn/no-null -- the snapshot is JSON, and scripts/legislation.ts writes null for a missing date
			stageDate: null,
			// eslint-disable-next-line unicorn/no-null -- as above: a bill with no history
			lastAction: null,
			sponsors: [],
			// eslint-disable-next-line unicorn/no-null -- as above: a bill with no legislature link
			officialUrl: null
		}),
		trackedBill({
			id: 5,
			jurisdiction: 'US',
			number: 'HB5',
			title: 'Doulas for All Act',
			description: '',
			stage: 'introduced',
			sponsors: ['A Member (D)', 'B Member (R)'],
			lastAction: { date: '2026-03-01', action: 'Referred to the Committee on Energy and Commerce.' },
			officialUrl: 'https://www.congress.gov/bill/119th-congress/house-bill/5'
		})
	]
};
