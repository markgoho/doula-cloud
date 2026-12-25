import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * Every tab title on the site is `{Page} — {Service name}`, built by
 * `formatPageTitle` and never written out by hand (#1756,
 * docs/design/govuk-alignment.md, "Page titles").
 *
 * The two exceptions are a Practice's own page and its request page, which
 * the same document records: their one segment already names the Practice.
 */
const NAMES_THE_PRACTICE = new Set(['routes/p/[slug]/+page.svelte', 'routes/p/[slug]/request/+page.svelte']);

const sourceRoot = fileURLToPath(new URL('../', import.meta.url));

describe('a tab title', () => {
	it('is built by formatPageTitle on every page of the site', () => {
		const titled = readdirSync(sourceRoot, { recursive: true, encoding: 'utf8' })
			.filter((file) => file.endsWith('.svelte'))
			.map((file) => {
				const source = readFileSync(`${sourceRoot}${file}`, 'utf8');
				const isDerived = source.includes('const tabTitle = $derived(formatPageTitle(');
				const titles = source.match(/<title>.*/g) ?? [];
				return { file, titles: isDerived ? titles.filter((title) => title !== '<title>{`${tabTitle}`}</title>') : titles };
			})
			.filter(({ titles }) => titles.length > 0);
		const byHand = titled.filter(({ titles }) => titles.some((title) => !title.startsWith('<title>{formatPageTitle(')));

		expect(titled.length).toBeGreaterThan(byHand.length);
		expect(new Set(byHand.map(({ file }) => file))).toEqual(NAMES_THE_PRACTICE);
	});
});
