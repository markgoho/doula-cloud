import {
	BACKUP_SCREEN,
	MISSING,
	ONE_RECORD,
	PAID_BY_THE_WEEK,
	WHO_IS_ON_CALL,
	type Comparison
} from '../comparison.js';

// Copy, and where each fact about HoneyBook was read:
// docs/copy/compare-honeybook.md.
export const comparison: Comparison = {
	tool: 'HoneyBook',
	opening: [
		'HoneyBook works for all kinds of small businesses, such as wedding photographers, florists, consultants and doulas.',
		"You're on call for weeks, for a day nobody can name, and sometimes your backup is the one who goes. DoulaCloud is built for that."
	],
	needs: {
		heading: 'What a birth needs',
		intro: "HoneyBook's page for doulas covers contracts, invoices and booking. It doesn't mention being on call or having a backup.",
		points: [WHO_IS_ON_CALL, BACKUP_SCREEN, PAID_BY_THE_WEEK, ONE_RECORD]
	},
	yearly: 348,
	charges:
		"HoneyBook's lowest price is $29 a month, billed yearly. That's $348 a year, whether you take on two births or twenty.",
	team: "If there are two of you, HoneyBook's team members start on its Essentials plan, the next one up.",
	better:
		'you want clients to book a time with you or fill in an intake form online, or you want an app from an app store',
	missing: MISSING
};
