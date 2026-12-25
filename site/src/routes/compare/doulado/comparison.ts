import { BACKUP_SCREEN, WHO_IS_ON_CALL, type Comparison } from '../comparison.js';

// Copy, and where each fact about Doulado was read:
// docs/copy/compare-doulado.md.
export const comparison: Comparison = {
	tool: 'Doulado',
	opening: [
		'Doulado is made for doulas too. It has contracts, invoices and an on-call calendar, and it charges by the month.'
	],
	isPriceFirst: true,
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
	// The page says "2 Months Free" on an annual plan and prints no annual
	// price, so ten months of $19. Counted from $228 it would lean our way.
	yearly: 190,
	charges:
		"Doulado's lowest price is $19 a month. Paid for a year, with the two free months it offers, that's $190. You can pause or cancel it at any time.",
	team: "If there are two of you, Doulado's teams are on its Premium plan. That's $29 a month, or $290 a year counted the same way.",
	refund: "Doulado says it doesn't refund a payment once it's made.",
	better:
		'you bill Medicaid or private insurance, or you want booking pages, video appointments or texts to your clients',
	missing: 'remind a client about a late invoice or sync with your calendar'
};
