import { BACKUP_SCREEN, WHO_IS_ON_CALL, type Comparison } from '../comparison.js';

// Copy, and where each fact about Doulado was read:
// docs/copy/compare-doulado.md.
export const comparison: Comparison = {
	tool: 'Doulado',
	opening: [
		'Doulado charges by the month. If you bill insurance, it charges another $1 for each claim, each coverage check and each electronic payment notice.',
		'DoulaCloud charges for each birth. Once New York Medicaid billing is on, claims are part of that price.'
	],
	claims: 'On Doulado, claims need at least the Premium plan, at $29 a month, before the $1 charges.',
	alternative: 'DoulaCloud is a Doulado alternative that you pay for by the birth',
	needs: {
		heading: "When you can't be there",
		intro: 'Doulado has teams and an on-call calendar. In DoulaCloud, it works like this.',
		points: [
			{
				lead: 'You ask a backup, with the fee in writing.',
				text: 'The other doula sees what you\'ll pay before saying yes, makes a free sign-in, and pays nothing.',
				more: { href: '/contractor-doulas', text: 'Working with contractors' }
			},
			BACKUP_SCREEN,
			WHO_IS_ON_CALL
		]
	},
	charges:
		'Doulado starts at $19 a month, or $228 a year. Pay for the year up front and two months are free, which works out to $190. You can pause or cancel anytime.',
	team: "If there are two of you, Doulado's teams are on its Premium plan.",
	refund: "Doulado says it doesn't refund a payment once it's made."
};
