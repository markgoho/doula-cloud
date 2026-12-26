import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { buildAskSource, MAX_PLACE, MAX_SHARED, readPage, type SiteBuild } from '#lib/askSource.js';
import { formatPageTitle } from '#lib/product.js';

const html = (title: string, main: string) => `<html><head><title>${formatPageTitle(title)}</title></head><body><header>Menu</header><main>${main}</main><footer>Foot</footer></body></html>`;

const bill = (words: string) => `<li class="bill s-1"><span aria-hidden="true">HB1</span><a href="/x">HB1: ${words}</a></li>`;

const SAVED = { name: 'saved-twins', question: 'Do twins cost more?', answer: 'No.', pages: [{ path: '/pricing', title: 'Pricing' }] };

function build(changes: Partial<SiteBuild> = {}): SiteBuild {
	return {
		pages: new Map([
			['/', html('DoulaCloud: software', '<h1>Software</h1>')],
			['/pricing', html('Pricing', '<h1>Pricing</h1><p>$20</p>')],
			['/ask', html('Ask', '<h1>Ask</h1>')],
			['/404', html('Not here', '<h1>Not here</h1>')],
			['/help', html('Help', '<h1>Help</h1>')],
			['/guides', html('Guides', '<h1>Guides</h1>')],
			['/help/invoices', html('Send an invoice', '<h1>Send an invoice</h1>')],
			['/p/rochester-doulas', html('Rochester Doulas', '<h1>Rochester</h1>')],
			['/doula-legislation/ohio', html('Bills in Ohio', `<ul>${bill('One')}${bill('Two')}</ul>`)],
			['/doula-legislation/ohio/hb1', html('HB1', '<h1>HB1</h1>')],
			['/doula-legislation/federal', html('Bills in Congress', '<h1>Congress</h1>')],
			['/doula-reimbursement/ohio', html('Who pays in Ohio', '<p>Medicaid</p>')],
			['/tools/medicaid-doula-fees/ohio', html('What Ohio pays', '<p>$600</p>')]
		]),
		listed: new Set(['/', '/pricing', '/ask', '/guides', '/help', '/help/invoices', '/p/rochester-doulas', '/doula-legislation/ohio', '/doula-legislation/ohio/hb1']),
		facts: '# Facts\n\n<!-- a note\nover two lines -->\n\n- One Credit is $20. <!-- source: api/x.go -->\n',
		copy: { page: { title: 'Ask' }, lines: { care: 'Ask a midwife.' }, questions: [{ name: 'twins', page: '/pricing', question: 'Do twins cost more?' }], saved: [SAVED] },
		warn: () => {},
		digest: (text) => createHash('sha256').update(text).digest('hex'),
		...changes
	};
}

describe('readPage', () => {
	it('keeps the words a reader sees, one block to a line', () => {
		const page = readPage('/x', html('A &amp; B', `
			<nav>Crumbs</nav><div data-ways-in><h2>Questions</h2></div><section data-read-next><h2>Read next</h2></section><h1>It&#39;s <em>one</em> line</h1><svg><title>No</title></svg>
			<table><tr><th>Birth</th><td>$20</td></tr></table>
			<form><label>Name</label><input></form><script>let a = 1;</script><ul><li class="bill">Fish &copy; chips</li></ul>
			<details><summary>More</summary><p>Folded</p></details>`));
		expect(page).toEqual({ path: '/x', title: 'A & B', text: 'It\'s one line\nBirth $20\nFish &copy; chips\nMore\nFolded' });
	});
});

describe('buildAskSource', () => {
	it('gives every question the content pages and the facts, and each place its own', () => {
		const source = buildAskSource(build());
		expect(source.facts).toBe('# Facts\n\n- One Credit is $20.');
		expect(source.pages.map((page) => page.path)).toEqual(['/', '/pricing']);
		expect(source.places).toEqual({
			federal: { name: 'Congress', pages: [{ path: '/doula-legislation/federal', title: 'Bills in Congress', text: 'Congress' }] },
			ohio: {
				name: 'Ohio',
				pages: [
					{ path: '/doula-legislation/ohio', title: 'Bills in Ohio', text: 'HB1: One\nHB1: Two' },
					{ path: '/doula-reimbursement/ohio', title: 'Who pays in Ohio', text: 'Medicaid' },
					{ path: '/tools/medicaid-doula-fees/ohio', title: 'What Ohio pays', text: '$600' }
				]
			}
		});
		expect(source.lines).toEqual({ care: 'Ask a midwife.' });
		expect(source.questions).toHaveLength(1);
		expect(source.saved).toEqual([SAVED]);
	});

	it('has one version for one content, and a new one for any change', () => {
		const { version } = buildAskSource(build());
		expect(version).toMatch(/^[\da-f]{12}$/);
		expect(buildAskSource(build()).version).toBe(version);
		const { copy } = build();
		const pages = new Map([...build().pages, ['/tools/medicaid-doula-fees/ohio', html('What Ohio pays', '<p>$700</p>')] as const]);
		for (const changed of [{ facts: '- New.' }, { pages }, { copy: { ...copy, lines: { care: 'New.' } } }, { copy: { ...copy, questions: [] } }, { copy: { ...copy, saved: [{ ...SAVED, answer: 'New.' }] } }]) {
			expect(buildAskSource(build(changed)).version).not.toBe(version);
		}
	});

	it('cuts a place at its last whole bill, and says so', () => {
		const warn = vi.fn();
		const long = 'x'.repeat(MAX_PLACE / 2);
		const ohio = html('Bills in Ohio', `<h1>Ohio</h1><ul>${bill(long)}${bill(long)}${bill('Short')}</ul>`);
		const pages = new Map([...build().pages, ['/doula-legislation/ohio', ohio] as const]);
		const [bills] = buildAskSource(build({ pages, warn })).places['ohio']?.pages ?? [];
		expect(bills?.text).toBe(`Ohio\nHB1: ${long}`);
		expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('without its last 2 bills'));
	});

	it.each<[string, Partial<SiteBuild>, string]>([
		['more than a question can carry', { facts: 'x'.repeat(MAX_SHARED) }, 'over 150000'],
		['a page with no words', { pages: new Map([['/pricing', html('Pricing', '')]]) }, '/pricing has no title or no words'],
		['a place nobody can name', { pages: new Map([['/pricing', html('Pricing', '$20')], ['/doula-legislation/narnia', html('Bills', 'Bills')]]) }, 'narnia is not a place'],
		['a question on a page that is gone', { pages: new Map() }, '"twins" stands on /pricing'],
		['a question to press with no answer', { copy: { ...build().copy, saved: [] } }, '"twins" has no saved answer'],
		['an answer from no page', { copy: { ...build().copy, saved: [{ ...SAVED, pages: [] }] } }, '"saved-twins" names no page'],
		['an answer from a page with another title', { copy: { ...build().copy, saved: [{ ...SAVED, pages: [{ path: '/pricing', title: 'Old' }] }] } }, '"saved-twins" names no page']
	])('fails on %s', (_, changes, message) => {
		expect(() => buildAskSource(build(changes))).toThrow(message);
	});
});
