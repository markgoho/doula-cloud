import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { PRODUCT_NAME } from '#lib/product.js';
import { defineSearchPage } from '#lib/searchPage.js';

// The price the Terms in force state, at the moment of the build (#1841).
const price = creditPriceForCopy(versionInForce(TERMS, new Date()));

// The job page for paying by the birth (#3088). Copy and the reason for
// each line: docs/copy/pay-per-birth-page.md.
export default defineSearchPage({
	path: '/pay-per-birth',
	related: ['/doula-payment-schedule', '/doula-on-call-schedule'],
	title: 'Doula software you pay for by the birth',
	headline: "Stop paying for doula software in the months you don't take on a birth",
	description: `${PRODUCT_NAME} is software for running a doula practice, and it opens in January 2027. ${price} for each birth you take on. Your first three are free.`,
	updated: '2026-12-25'
});
