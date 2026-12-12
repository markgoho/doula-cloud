import { error } from '@sveltejs/kit';
import { jurisdictionPath, jurisdictionSlug } from '#lib/legislation.js';
import { billsToShow, hasCalculator, isPaying, isAboutMedicaid, statePage } from '#lib/medicaidFees.js';
import { STATE_FEES } from '#lib/medicaidFeeStates.js';
import { legislation } from '../../doula-legislation/data.js';

// What a state's page reads (#3326), in the server render only: the two
// routes, with and without the calculator, share it, and only this state's
// few bills travel to the page, never the bills snapshot (#3273).

export function stateSlugs(isCalculator: boolean): { state: string }[] {
	return STATE_FEES.filter((fees) => hasCalculator(fees) === isCalculator).map((fees) => ({
		state: jurisdictionSlug(fees.code)
	}));
}

export function loadState(slug: string) {
	const fees = STATE_FEES.find((candidate) => jurisdictionSlug(candidate.code) === slug);
	if (fees === undefined) error(404, 'No such state');
	const place = legislation.find((candidate) => candidate.code === fees.code);
	return {
		fees,
		page: statePage(fees),
		bills: billsToShow(place).map((bill) => ({
			id: bill.id,
			number: bill.number,
			title: bill.title,
			stage: bill.stage,
			path: bill.path,
			isOpen: bill.stage !== 'law',
			isAboutMedicaid: isAboutMedicaid(bill)
		})),
		hasBillData: legislation.length > 0,
		legislationPath: place !== undefined && place.aboutDoulas > 0 ? jurisdictionPath(fees.code) : undefined,
		paying: STATE_FEES.filter((other) => isPaying(other.status)).map((other) => other.code)
	};
}

export type StateData = ReturnType<typeof loadState>;
