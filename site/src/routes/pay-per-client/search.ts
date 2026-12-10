import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { PRODUCT_NAME } from '#lib/product.js';
import { defineSearchPage } from '#lib/searchPage.js';

// The price the Terms in force state, at the moment of the build (#1841).
const price = creditPriceForCopy(versionInForce(TERMS, new Date()));

// The job page for paying by the client (#3088). Copy and the reason for
// each line: docs/copy/pay-per-client-page.md.
export default defineSearchPage({
	path: '/pay-per-client',
	title: 'Paying for doula software by the client, not by the month',
	description: `${PRODUCT_NAME} is software for running a doula practice, opening in January 2027. A Credit is ${price} and covers your work with one client for one baby. There's no subscription, and your first three are free.`,
	updated: '2026-12-10'
});
