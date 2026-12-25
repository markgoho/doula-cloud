import {
	BACKUP_SCREEN,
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
	claims: "HoneyBook's pricing page and its page for doulas don't mention Medicaid or insurance claims.",
	alternative: 'DoulaCloud is a HoneyBook alternative made for doulas',
	needs: {
		heading: 'What a birth needs',
		intro: "HoneyBook's page for doulas doesn't mention being on call or having a backup. DoulaCloud starts there.",
		points: [WHO_IS_ON_CALL, BACKUP_SCREEN, PAID_BY_THE_WEEK, ONE_RECORD]
	},
	charges:
		"HoneyBook's lowest price is $29 a month, billed yearly. That's $348 a year, whether you take on ten births or none.",
	team: "If there are two of you, HoneyBook's team members start on its Essentials plan, which costs more."
};
