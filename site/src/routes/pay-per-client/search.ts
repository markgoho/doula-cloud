import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
import { PRODUCT_NAME } from '#lib/product.js';
import { defineSearchPage } from '#lib/searchPage.js';

// The price the Terms in force state, at the moment of the build (#1841).
const price = creditPriceForCopy(versionInForce(TERMS, new Date()));

// The job page for paying by the client (#3088). Copy and the reason for
// each line: docs/copy/pay-per-client-page.md.
export default defineSearchPage({
	path: '/pay-per-client',
	related: ['/compare/honeybook', '/compare/dubsado'],
	title: 'Doula software you pay for by the client',
	description: `${PRODUCT_NAME} is software for running a doula practice, and it opens in January 2027. Each new client is ${price} and covers your work with that client for one baby. Your first three are free.`,
	updated: '2026-12-10'
});
