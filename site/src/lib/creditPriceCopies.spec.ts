import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TERMS, creditPrice } from './legal.js';

/*
 * The documents that state the price of a Credit by hand (#1841). Each
 * version of the Terms states the price, and every page prints it from
 * there (legal.ts's creditPrice); a Markdown document cannot import a
 * value, so this spec reads each one and fails when the price it states
 * is not the price of the newest version of the Terms.
 *
 * The newest version, not the one in force: a rise lands with its text
 * 60 days or more before it starts, and these documents change in that
 * same commit (docs/environment.md, "A rise in the price of a Credit"),
 * so during the notice they already state the coming price. Comparing
 * them with the version in force would fail for the whole notice.
 *
 * The site job runs for a change to any of these documents, so a document
 * edited alone is held to this too.
 */
const repoRoot = new URL('../../../', import.meta.url);

function read(path: string): string {
	return readFileSync(fileURLToPath(new URL(path, repoRoot)), 'utf8');
}

// Each document, and the sentences in it that state the price. A pattern
// captures the price as written.
// `whole` marks a document that writes a whole-dollar price with no
// cents, "$20", as the marketing site's copy does.
const COPIES: readonly { path: string; sentences: readonly RegExp[]; whole?: true }[] = [
	{ path: 'docs/copy/terms-of-service-page.md', sentences: [/A Credit costs \*\*(\$[\d,.]+)\*\*/g] },
	{
		path: 'docs/marketing/message.md',
		sentences: [/(\$\d+) for each birth you take on\./g, /A Credit is (\$[\d,.]+)\./g],
		whole: true
	},
	{
		path: 'docs/copy/home-page.md',
		sentences: [/(\$\d+) for each birth you take on\./g, /A Credit is (\$[\d,.]+)\./g],
		whole: true
	},
	{
		path: 'docs/copy/pay-per-birth-page.md',
		sentences: [/(\$[\d,.]+) for each birth you take on\./g, /It's (\$[\d,.]+) a birth whatever/g, /A Credit is (\$[\d,.]+)\./g],
		whole: true
	},
	{ path: 'docs/copy/doula-payment-schedule.md', sentences: [/A Credit is (\$[\d,.]+), and/g], whole: true },
	{ path: 'docs/copy/doula-medicaid-billing.md', sentences: [/A Credit is (\$[\d,.]+)\./g], whole: true },
	{ path: 'docs/copy/doula-on-call-schedule.md', sentences: [/A Credit is (\$[\d,.]+), and/g], whole: true },
	{ path: 'docs/copy/contractor-doulas-page.md', sentences: [/A Credit is (\$[\d,.]+), and/g], whole: true },
	{ path: 'docs/copy/compare-spreadsheets.md', sentences: [/A Credit is (\$[\d,.]+), and/g], whole: true },
	{ path: 'docs/copy/postpartum-doula-hours.md', sentences: [/on its own is (\$[\d,.]+), however/g], whole: true },
	{
		path: 'docs/copy/compare-honeybook.md',
		sentences: [/(\$[\d,.]+) for each birth you take on\./g],
		whole: true
	},
	{
		path: 'docs/copy/compare-dubsado.md',
		sentences: [/(\$[\d,.]+) for each birth you take on\./g],
		whole: true
	},
	{
		path: 'docs/copy/compare-doulado.md',
		sentences: [/(\$[\d,.]+) for each birth you take on\./g],
		whole: true
	},
	{
		path: 'docs/copy/pricing-page.md',
		sentences: [/# (\$[\d,.]+) a birth/g, /What (\$\d+) covers/g, /A Credit is (\$[\d,.]+)\./g, /(\$[\d,.]+) for each birth you take on\./g, /When it's another (\$\d+)/g],
		whole: true
	},
	{
		path: 'docs/copy/qa-facts.md',
		sentences: [/One Credit costs (\$[\d,.]+) and/g],
		whole: true
	},
	{
		path: 'docs/copy/ask-page.md',
		sentences: [/(\$[\d,.]+) for each birth/g],
		whole: true
	},
	{
		path: 'docs/copy/qa-questions.md',
		sentences: [/(\$[\d,.]+) a birth/g, /(\$[\d,.]+) for postpartum care sold on its own/g],
		whole: true
	},
	{
		path: 'docs/copy/vendor-listings.md',
		sentences: [/A Credit is (\$[\d,.]+)\./g, /\| Starting price \| (\$[\d,.]+), for one Credit/g],
		whole: true
	}
];

const newestVersion = TERMS.versions.at(-1);
if (!newestVersion) throw new Error('the Terms of Service have no version');
const newest = creditPrice(newestVersion);
const newestWhole = newest.replace(/\.00$/, '');

describe('the documents that state the price of a Credit by hand (#1841)', () => {
	it.each(COPIES)('$path states the price of the newest version of the Terms', ({ path, sentences, whole }) => {
		const text = read(path);
		for (const sentence of sentences) {
			const prices = text
				.matchAll(sentence)
				.map(([, price]) => price)
				.toArray();
			expect(prices, `${path} has no sentence like ${sentence}`).not.toEqual([]);
			expect(prices).toEqual(prices.map(() => (whole ? newestWhole : newest)));
		}
	});

	it.each(['site/src/routes/+page.svelte', 'site/src/routes/pricing/+page.svelte'])(
		'%s prints the price from the Terms and types no dollar amount of its own (#284)',
		(path) => {
			expect(read(path)).not.toMatch(/\$\d/);
		}
	);

	// So a rise finds every copy from one list, and a copy added here is
	// added to the procedure too.
	it('the procedure for a rise names every one of them', () => {
		const procedure = /^### A rise in the price of a Credit\n([\s\S]*?)^### /m.exec(read('docs/environment.md'));
		expect(procedure?.[1], 'docs/environment.md has no "A rise in the price of a Credit" section').toBeDefined();
		for (const { path } of COPIES) expect(procedure?.[1]).toContain(`\`${path}\``);
	});
});
