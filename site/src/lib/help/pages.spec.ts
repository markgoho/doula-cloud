import { describe, expect, it } from 'vitest';
import { madeUpHelp } from './fixture.js';
import { helpPages, sitemapPaths, type HelpBody, type HelpPage, type RunView } from './pages.js';

const pages = helpPages(madeUpHelp);

function at(path: string): HelpPage {
	const page = pages.find((each) => each.path === path);
	if (page === undefined) throw new Error(`no page at ${path}`);
	return page;
}

function bodyAt<Kind extends HelpBody['kind']>(path: string, kind: Kind): Extract<HelpBody, { kind: Kind }> {
	const { body } = at(path);
	if (body.kind !== kind) throw new Error(`${path} is ${body.kind}`);
	return body as Extract<HelpBody, { kind: Kind }>;
}

const partsAt = (path: string) => bodyAt(path, 'section').groups.flatMap((group) => group.parts);
const textOf = (runs: readonly RunView[]) => runs.map(({ text }) => text).join('');
const hrefsOf = (value: unknown): string[] =>
	JSON.stringify(value)
		.matchAll(/"href":"([^"]*)"/g)
		.map(([, href = '']) => href)
		.toArray();

describe("Help's addresses", () => {
	it('are the question, each reader’s list, each section with and without a reader, and the shared pages', () => {
		expect(pages.map(({ path }) => path)).toEqual([
			'/help',
			'/help/run-a-team',
			'/help/contractor',
			'/help/getting-started',
			'/help/clients',
			'/help/a-clients-page',
			'/help/staff',
			'/help/signing-in',
			'/help/run-a-team/getting-started',
			'/help/run-a-team/clients',
			'/help/run-a-team/a-clients-page',
			'/help/run-a-team/staff',
			'/help/contractor/getting-started',
			'/help/contractor/clients',
			'/help/contractor/a-clients-page',
			'/help/contractor/staff'
		]);
	});

	it('has every link in Help go to one of them', () => {
		const paths = new Set(pages.map(({ path }) => path));
		const links = hrefsOf(pages).filter((href) => href.startsWith('/help')).map((href) => href.split('#', 1).join(''));
		expect(links.length).toBeGreaterThan(20);
		expect(links.filter((href) => !paths.has(href))).toEqual([]);
	});
});

describe('pages the menu folds away', () => {
	const folded = helpPages({
		...madeUpHelp,
		sections: madeUpHelp.sections.map((section) => (section.under === undefined ? section : { ...section, isFolded: true })),
		written: madeUpHelp.written.map((section) =>
			section.page === 'clients' ? { ...section, parts: section.parts.map((part) => ({ ...part, pages: ['a-clients-page', 'staff'] as const })) } : section
		)
	});
	const foldedAt = (path: string) => folded.find((page) => page.path === path);
	const menuAt = (path: string) => foldedAt(path)?.menu.map(({ name }) => name);

	it('are in the menu only while their section, or one of them, is open', () => {
		expect(menuAt('/help/contractor/getting-started')).toEqual(['Getting started', 'Clients', 'Signing in']);
		expect(menuAt('/help/contractor/clients')).toEqual(['Getting started', 'Clients', "A Client's page", 'Signing in']);
		expect(menuAt('/help/contractor/a-clients-page')).toEqual(menuAt('/help/contractor/clients'));
	});

	it('are listed by the part that names them, for a reader who has them', () => {
		const body = foldedAt('/help/contractor/clients')?.body;
		expect(body?.kind === 'section' && body.groups[0]?.parts[0]?.pages.map(({ name, purpose }) => [name, textOf(purpose)])).toEqual([
			["A Client's page", 'See one Client.']
		]);
	});

	it('come after their section in the breadcrumbs, and link back to it', () => {
		expect(foldedAt('/help/contractor/a-clients-page')?.parents.map(({ path }) => path)).toEqual(['/help', '/help/run-a-team/clients']);
		expect(foldedAt('/help/contractor/a-clients-page')?.parent).toEqual({ name: 'Clients', href: '/help/contractor/clients' });
	});
});

const besideAt = (path: string) => [at(path).previous?.name, at(path).next?.name];

describe('one reader’s version', () => {
	it('gives each reader the parts, lines, notes and picture words that are theirs', () => {
		expect(textOf(at('/help/run-a-team/clients').purpose)).toBe('See everyone in one list.');
		expect(textOf(at('/help/contractor/clients').purpose)).toBe("See the Clients you're on.");
		expect(partsAt('/help/run-a-team/clients').map(({ key }) => key)).toEqual(['past', 'a-card', 'add']);
		expect(partsAt('/help/contractor/clients').map(({ key }) => key)).toEqual(['past', 'a-card']);
		expect(partsAt('/help/run-a-team/clients')[2]?.notes).toHaveLength(1);
		expect(partsAt('/help/contractor/clients')[1]?.pictures[0]?.alt).toBe('One card.');
	});

	it('numbers the parts the whole screen points at, in their order, and no others', () => {
		const body = bodyAt('/help/run-a-team/clients', 'section');
		expect(body.markers).toEqual([
			{ number: 1, href: '#a-card', name: 'A card', x: 20, y: 50 },
			{ number: 2, href: '#add', name: 'Add a Client', x: 40, y: 10 }
		]);
		expect(partsAt('/help/run-a-team/clients').map(({ number }) => number)).toEqual([undefined, 1, 2]);
		expect(body.screen).toEqual({
			src: '/help/pictures/clients/screen-team.webp',
			alt: 'The list, with two Clients.',
			width: 1280,
			height: 800
		});
	});

	it('puts parts of one group under its heading', () => {
		const { groups } = bodyAt('/help/run-a-team/clients', 'section');
		expect(groups.map(({ heading, parts }) => [heading, parts.length])).toEqual([
			['The list', 2],
			[undefined, 1]
		]);
	});

	it('keeps the reader on every tab, menu item, related page and link in the words, but for the shared pages', () => {
		const page = at('/help/contractor/clients');
		const others = new Set(page.tabs.map(({ href }) => href));
		const links = hrefsOf({ menu: page.menu, body: page.body }).filter((href) => !href.startsWith('#') && !others.has(href));
		expect(new Set(links.filter((href) => !href.startsWith('/help/contractor/')))).toEqual(new Set(['/help/signing-in', '/pricing']));
		expect(hrefsOf(partsAt('/help/run-a-team/clients')[2])).toEqual(['/help/run-a-team/staff#roles']);
		expect(bodyAt('/help/run-a-team/clients', 'section').related.map(({ href }) => href)).toEqual(['/help/run-a-team/staff', '/help/signing-in']);
	});

	it('keeps the page when the reader changes, a section that reader lacks included', () => {
		expect(at('/help/run-a-team/staff').tabs.map(({ href, isCurrent }) => [href, isCurrent])).toEqual([
			['/help/run-a-team/staff', true],
			['/help/contractor/staff', false]
		]);
		expect(at('/help/run-a-team').tabs.map(({ href }) => href)).toEqual(['/help/run-a-team', '/help/contractor']);
	});

	it('has that reader’s own menu, then the shared pages, with the current page marked', () => {
		expect(at('/help/contractor/clients').menu.map(({ name, isCurrent, isUnder }) => [name, isCurrent, isUnder])).toEqual([
			['Getting started', false, false],
			['Clients', true, false],
			["A Client's page", false, true],
			['Signing in', false, false]
		]);
	});

	it('has the pages either side of it in that menu', () => {
		expect(besideAt('/help/run-a-team/getting-started')).toEqual([undefined, 'Clients']);
		expect(besideAt('/help/run-a-team/staff')).toEqual(["A Client's page", 'Signing in']);
		expect(besideAt('/help/contractor/a-clients-page')).toEqual(['Clients', 'Signing in']);
		expect(besideAt('/help/contractor/staff')).toEqual([undefined, undefined]);
		expect(besideAt('/help/signing-in')).toEqual([undefined, undefined]);
	});

	it('leaves a related page out where it is already beside it', () => {
		const written = madeUpHelp.written.map((section) =>
			section.page === 'staff' ? { ...section, related: [{ to: 'a-clients-page' }, { to: 'clients' }, { to: 'signing-in' }] as const } : section
		);
		const body = helpPages({ ...madeUpHelp, written }).find(({ path }) => path === '/help/run-a-team/staff')?.body;
		expect(body?.kind === 'section' && body.related.map(({ name }) => name)).toEqual(['Clients']);
	});

	it('says a section comes with the first Client only where it does', () => {
		const { foot } = bodyAt('/help/contractor/clients', 'section');
		expect(foot).toEqual({ question: [{ text: "Clients isn't in your menu?" }], answer: [{ text: 'It comes with your first Client.' }] });
		expect(bodyAt('/help/run-a-team/staff', 'section').foot).toBeUndefined();
	});

	it('is short where the reader’s menu lacks the section', () => {
		const { words } = bodyAt('/help/contractor/staff', 'notInMenu');
		expect(words.map((line) => textOf(line))).toEqual(["Staff isn't in your menu. Only an Owner has it, so ask one."]);
		expect(at('/help/contractor/staff').purpose).toEqual([]);
		expect(at('/help/contractor/staff').description).toBe('See who works here.');
	});

	it('leaves out a picture that is not taken yet', () => {
		const [body] = helpPages({ ...madeUpHelp, pictures: {} })
			.filter(({ path }) => path === '/help/run-a-team/clients')
			.map((page) => page.body);
		expect(body).toMatchObject({ kind: 'section', screen: undefined, markers: [] });
	});

	it('refuses a section with no file', () => {
		expect(() => helpPages({ ...madeUpHelp, written: [] })).toThrow('Help has no file for');
	});
});

describe('the pages with no reader', () => {
	it('offers the readers for one section, and keeps the section', () => {
		expect(bodyAt('/help/clients', 'choice').choices.map(({ href }) => href)).toEqual(['/help/run-a-team/clients', '/help/contractor/clients']);
	});

	it('asks how you work at /help, and links to the shared pages', () => {
		const { choices, others } = bodyAt('/help', 'choice');
		expect(choices.map(({ href }) => href)).toEqual(['/help/run-a-team', '/help/contractor']);
		expect(others.map(({ href, purpose }) => [href, textOf(purpose)])).toEqual([['/help/signing-in', 'Get back in.']]);
	});

	it('gives a shared page no tabs and no menu, and links it to a section with no reader chosen', () => {
		expect(at('/help/signing-in')).toMatchObject({ tabs: [], menu: [], title: 'Signing in' });
		expect(hrefsOf(partsAt('/help/signing-in'))).toEqual(['/help/clients']);
	});

	it('lists a reader’s pages with what each is for', () => {
		const list = bodyAt('/help/contractor', 'list').pages;
		expect(list.map(({ name, purpose }) => [name, textOf(purpose)])).toEqual([
			['Getting started', 'Begin here.'],
			['Clients', "See the Clients you're on."],
			["A Client's page", 'See one Client.'],
			['Signing in', 'Get back in.']
		]);
	});

	it('gives a reader with no menu only the shared pages', () => {
		const list = helpPages({ ...madeUpHelp, menus: {} }).find(({ path }) => path === '/help/contractor')?.body;
		expect(list).toMatchObject({ pages: [{ name: 'Signing in' }] });
	});
});

describe('what search engines are told', () => {
	it('names the version for a team as the address of all of a section’s versions, the short one included', () => {
		expect(at('/help/contractor/clients').canonicalPath).toBe('/help/run-a-team/clients');
		expect(at('/help/contractor/staff').canonicalPath).toBe('/help/run-a-team/staff');
		expect(at('/help/contractor').canonicalPath).toBe('/help/run-a-team');
		expect(at('/help/signing-in').canonicalPath).toBe('/help/signing-in');
	});

	it('keeps only a section with no reader out of search', () => {
		expect(pages.filter(({ isIndexed }) => !isIndexed).map(({ path }) => path)).toEqual([
			'/help/getting-started',
			'/help/clients',
			'/help/a-clients-page',
			'/help/staff'
		]);
	});

	it('lists the canonical pages in the sitemap', () => {
		expect(sitemapPaths(pages)).toEqual([
			'/help',
			'/help/run-a-team',
			'/help/signing-in',
			'/help/run-a-team/getting-started',
			'/help/run-a-team/clients',
			'/help/run-a-team/a-clients-page',
			'/help/run-a-team/staff'
		]);
	});
});
