import { error } from '@sveltejs/kit';
import { jurisdictionPath, jurisdictionSlug } from '#lib/legislation.js';
import { billsToShow, isPaying, namesMedicaid, statePage } from '#lib/medicaidFees.js';
import { STATE_FEES } from '#lib/medicaidFeeStates.js';
import { legislation } from '../../../doula-legislation/data.js';
import type { EntryGenerator, PageServerLoad } from './$types';

// One page per state and DC (#3326), at the slug /doula-legislation uses.
export const entries: EntryGenerator = () => STATE_FEES.map((fees) => ({ state: jurisdictionSlug(fees.code) }));

export const load: PageServerLoad = ({ params }) => {
	const fees = STATE_FEES.find((candidate) => jurisdictionSlug(candidate.code) === params.state);
	if (fees === undefined) error(404, 'No such state');
	const place = legislation.find((candidate) => candidate.code === fees.code);
	return {
		fees,
		page: statePage(fees),
		// Only this state's few bills travel to the page, never the snapshot.
		bills: billsToShow(place).map((bill) => ({
			id: bill.id,
			number: bill.number,
			title: bill.title,
			stage: bill.stage,
			path: bill.path,
			isOpen: bill.stage !== 'law',
			namesMedicaid: namesMedicaid(bill)
		})),
		legislationPath: place !== undefined && place.aboutDoulas > 0 ? jurisdictionPath(fees.code) : undefined,
		paying: STATE_FEES.filter((other) => isPaying(other.status)).map((other) => other.code)
	};
};
