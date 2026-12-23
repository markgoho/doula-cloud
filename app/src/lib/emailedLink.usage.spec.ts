import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { globFiles } from './globFiles';

/*
 * #4012: a URL's query is written to the request log, so no page reads a
 * credential from one or builds one. An emailed link's token is in the
 * fragment (`emailedLink.svelte.ts`); everything else goes in a body.
 */
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

const WORD = '[a-z_-]*(?:token|code|secret|signature|endpoint|password|credential)';
const IN_QUERY = new RegExp(
	String.raw`searchParams\s*\.\s*(?:get|has|set|append)\(\s*['"\x60](${WORD})['"\x60]|[?&](${WORD})=|new URLSearchParams\(\{\s*(${WORD})\b`,
	'gi'
);

const ALLOWED: Record<string, string> = {
	'app/src/routes/portal/(authenticated)/engagements/[engagementId]/invoices/[invoiceId]/+page.svelte: payment_intent_client_secret':
		'Stripe writes it into the return address; the page takes it off as it opens',
	'site/src/routes/how-many-doulas/+page.svelte: postal_code': 'a ZIP code, not a credential'
};

const namesIn = (source: string) =>
	source.matchAll(IN_QUERY).map(([, read, built, listed]) => read ?? built ?? listed).toArray();

const files = globFiles('{app,ops,site}/src/**/*.{svelte,ts}', { cwd: repoRoot }).filter(
	(file) => !file.includes('.spec.') && !file.includes('.fixture.')
);
const found = files.flatMap((file) =>
	namesIn(readFileSync(`${repoRoot}${file}`, 'utf8')).map((name) => `${file}: ${name}`)
);

describe('no credential is in a query string', () => {
	it('reads all three source trees', () => {
		for (const tree of ['app/', 'ops/', 'site/']) {
			expect(files.filter((file) => file.startsWith(tree)).length).toBeGreaterThan(10);
		}
	});

	it('finds only what is allowed, and everything that is', () => {
		expect(new Set(found)).toEqual(new Set(Object.keys(ALLOWED)));
	});

	it('finds each way of writing one, and leaves a fragment alone', () => {
		expect(namesIn("url.searchParams.get('token')")).toEqual(['token']);
		expect(namesIn('`/accept-invite?token=${token}`')).toEqual(['token']);
		expect(namesIn('new URLSearchParams({ endpoint })')).toEqual(['endpoint']);
		expect(namesIn('`/accept-invite#token=${token}`')).toEqual([]);
		expect(namesIn("url.searchParams.get('returnTo')")).toEqual([]);
	});
});

/*
 * #4169: a page that opens an emailed link keeps its token for a reload, so
 * the page must also drop it, on success and on a refusal no retry can change.
 */
const readSource = (file: string) => readFileSync(`${repoRoot}${file}`, 'utf8');
const linkPages = files.filter((file) => file.endsWith('.svelte') && readSource(file).includes('openEmailedLink('));

describe('every page that keeps an emailed token forgets it', () => {
	it('finds the pages', () => {
		expect(linkPages).toHaveLength(7);
	});

	it.each(linkPages)('%s', (file) => {
		const source = readSource(file);
		expect(source, 'forgets the token once it is spent').toMatch(/\blink\.forget\(/);
		expect(source, 'forgets it on a refusal of the link').toMatch(/\blink\.isRefused\(|\bisOfferOver\(/);
		expect(source, 'reads that refusal through the link, which forgets').not.toMatch(/\bisUnusableLink\b/);
	});
});
