import {
	BACKUP_SCREEN,
	MISSING,
	ONE_RECORD,
	PAID_BY_THE_WEEK,
	WHO_IS_ON_CALL,
	type Comparison
} from '../comparison.js';

// Copy, and where each fact about Dubsado was read:
// docs/copy/compare-dubsado.md.
export const comparison: Comparison = {
	tool: 'Dubsado',
	opening: [
		'Your backup needs a phone number, the birth plan, and what you talked about at the last visit.',
		'Dubsado is made for creative businesses, such as web designers, florists and wedding planners. Its workflows move a client from one step to the next. DoulaCloud is made for doulas.'
	],
	needs: {
		heading: 'What a birth needs',
		intro: "Dubsado has contracts, invoices and a client portal. Its home page and pricing page don't mention being on call or having a backup.",
		points: [BACKUP_SCREEN, WHO_IS_ON_CALL, PAID_BY_THE_WEEK, ONE_RECORD]
	},
	yearly: 335,
	charges: "Dubsado's lowest price is $335 a year, whether you take on two births or twenty.",
	team: 'Dubsado includes 3 more users. After that, you pay extra.',
	better:
		'you want clients to book a time with you or fill in a form online, or you want a mobile app',
	missing: MISSING
};
