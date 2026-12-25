import { page as testPage, userEvent } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PageInLayout from '../../routes/PageInLayout.svelte';
import { structuredDataProblems } from '../builtStructuredData.js';
import { madeUpHelp } from './fixture.js';
import HelpPage from './HelpPage.svelte';
import { helpPages } from './pages.js';

const pages = helpPages(madeUpHelp);

async function open(path: string) {
	const page = pages.find((each) => each.path === path);
	await render(PageInLayout, { page: HelpPage, pageProperties: { page } } as never);
}

const links = (name: string) =>
	testPage
		.getByRole('navigation', { name })
		.getByRole('link')
		.elements()
		.map((link) => link.getAttribute('href'));
const box = (element: Element) => element.getBoundingClientRect();
const head = (selector: string) => document.head.querySelector(selector);

describe('a section in one reader’s version', () => {
	it('has the reader, the title, its line, the screen, a part for each marker, then the related pages', async () => {
		await testPage.viewport(1280, 900);
		await open('/help/run-a-team/clients');
		const headings = testPage.getByRole('main').getByRole('heading').elements();
		expect(headings.map((heading) => [heading.tagName, heading.textContent.replaceAll(/\s+/g, ' ').trim()])).toEqual([
			['H1', 'Clients'],
			['H2', 'The list'],
			['H3', 'Past Clients'],
			['H3', '1 A card'],
			['H2', '2 Add a Client'],
			['H2', 'Related pages']
		]);
		await expect.element(testPage.getByText('See everyone in one list.')).toBeVisible();
		await expect.element(testPage.getByText('No Add a Client button?')).toBeVisible();
		await expect.element(testPage.getByText("Clients isn't in your menu?")).toBeVisible();
		expect(links('Related pages')).toEqual(['/help/run-a-team/staff', '/help/signing-in']);
		await expect.element(testPage.getByRole('main').getByRole('link', { name: 'hello@doula.cloud' })).toHaveAttribute('href', 'mailto:hello@doula.cloud');
	});

	it.each([1280, 320])('says who it is for in one line, which opens to the others, at %ipx', async (width) => {
		await testPage.viewport(width, 900);
		await open('/help/run-a-team/clients');
		const reader = testPage.getByRole('navigation', { name: 'How I work' });
		expect(reader.element().getBoundingClientRect().height).toBeLessThanOrEqual(48);
		expect(links('How I work')).toEqual([]);
		await reader.getByText('I run a team').click();
		await expect.element(reader.getByRole('link', { name: "I'm a contractor" })).toBeVisible();
		expect(links('How I work')).toEqual(['/help/contractor/clients']);
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	it.each([1280, 320])('ends with the pages before and after it in the menu, at %ipx', async (width) => {
		await testPage.viewport(width, 900);
		await open('/help/run-a-team/clients');
		const beside = testPage.getByRole('navigation', { name: 'Previous and next page' });
		await expect.element(beside.getByRole('link', { name: 'Previous Getting started' })).toHaveAttribute('href', '/help/run-a-team/getting-started');
		await expect.element(beside.getByRole('link', { name: "Next A Client's page" })).toHaveAttribute('href', '/help/run-a-team/a-clients-page');
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});

	it('has no previous page on the first', async () => {
		await open('/help/run-a-team/getting-started');
		expect(links('Previous and next page')).toEqual(['/help/run-a-team/clients']);
	});

	it('has neither on a page with no menu', async () => {
		await open('/help/signing-in');
		expect(testPage.getByRole('navigation', { name: 'Previous and next page' }).elements()).toEqual([]);
	});

	it('keeps the screen beside its parts on a wide window, and lines of words short', async () => {
		await testPage.viewport(2560, 1300);
		await open('/help/run-a-team/clients');
		const screen = box(testPage.getByRole('main').getByRole('img').first().element());
		const firstPart = testPage.getByRole('heading', { name: 'The list' });
		expect(box(firstPart.element()).left).toBeGreaterThan(screen.right);
		expect(box(testPage.getByText('See everyone in one list.').element()).width).toBeLessThan(900);
	});

	it('draws each number where its marker is, as a link to its part', async () => {
		await testPage.viewport(1280, 900);
		await open('/help/run-a-team/clients');
		const screen = testPage.getByAltText('The list, with two Clients.').element().getBoundingClientRect();
		const marker = testPage.getByRole('link', { name: '1, A card' });
		const drawn = marker.element().getBoundingClientRect();
		expect((drawn.x + drawn.width / 2 - screen.x) / screen.width).toBeCloseTo(0.2, 2);
		expect((drawn.y + drawn.height / 2 - screen.y) / screen.height).toBeCloseTo(0.5, 2);
		expect([drawn.width, drawn.height]).toEqual([44, 44]);
		await expect.element(marker).toHaveAttribute('href', '#a-card');
		expect(document.querySelector('#a-card')?.textContent).toContain('Each card is a Client.');
	});

	it('gives every picture its size, and loads one below the first screenful late', async () => {
		await open('/help/run-a-team/clients');
		const pictures = testPage.getByRole('main').getByRole('img').elements() as HTMLImageElement[];
		expect(pictures.map((picture) => ['width', 'height', 'loading'].map((name) => picture.getAttribute(name) ?? 'none'))).toEqual([
			['1280', '800', 'none'],
			['500', '300', 'lazy']
		]);
	});

	it('reaches the reader, the menu, the markers and the links in order by keyboard', async () => {
		await testPage.viewport(1280, 900);
		await open('/help/contractor/clients');
		(testPage.getByRole('navigation', { name: 'How I work' }).getByText("I'm a contractor").element() as HTMLElement).focus();
		const reached: (string | null | undefined)[] = [];
		for (let step = 0; step < 8; step += 1) {
			await userEvent.tab();
			reached.push(document.activeElement?.getAttribute('href'));
		}
		expect(reached).toEqual([
			'/help/contractor/getting-started',
			'/help/contractor/clients',
			'/help/contractor/a-clients-page',
			'/help/signing-in',
			'#a-card',
			'/help/signing-in',
			'/pricing',
			'/help/signing-in'
		]);
	});

	it('folds the menu under "Help pages" on a phone, and scrolls no way but down', async () => {
		await testPage.viewport(320, 700);
		await open('/help/run-a-team/clients');
		const root = document.documentElement;
		expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
		const staff = testPage.getByRole('navigation', { name: 'Help pages' }).getByRole('link', { name: 'Staff' });
		expect(staff.query()).toBeNull();
		(testPage.getByRole('navigation', { name: 'Help pages' }).getByText('Help pages').element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(staff).toBeVisible();
		expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
	});
});

describe('the other pages', () => {
	it('says why a section is not in a reader’s menu, beside that reader’s menu', async () => {
		await testPage.viewport(1280, 900);
		await open('/help/contractor/staff');
		await expect.element(testPage.getByText("Staff isn't in your menu.")).toBeVisible();
		expect(links('Help pages')).toContain('/help/contractor/clients');
	});

	it('asks how you work, at /help and for one section', async () => {
		await open('/help');
		await expect.element(testPage.getByRole('heading', { name: 'How do you work?' })).toBeVisible();
		await expect.element(testPage.getByRole('main').getByRole('link', { name: 'Signing in' })).toBeVisible();
	});

	it('offers one section to each reader, and no shared pages', async () => {
		await open('/help/clients');
		await expect.element(testPage.getByRole('link', { name: "I'm a contractor" })).toHaveAttribute('href', '/help/contractor/clients');
		expect(testPage.getByRole('heading', { name: 'The same for everyone' }).query()).toBeNull();
	});

	it('links a page the menu folds away to the page it is under, which lists it', async () => {
		const folded = helpPages({
			...madeUpHelp,
			sections: madeUpHelp.sections.map((section) => (section.under === undefined ? section : { ...section, isFolded: true })),
			written: madeUpHelp.written.map((section) =>
				section.page === 'clients' ? { ...section, parts: section.parts.map((part) => (part.key === 'past' ? { ...part, pages: ['a-clients-page' as const] } : part)) } : section
			)
		});
		await render(PageInLayout, { page: HelpPage, pageProperties: { page: folded.find(({ path }) => path === '/help/contractor/a-clients-page') } } as never);
		await expect.element(testPage.getByRole('main').getByRole('link', { name: 'Clients', exact: true })).toHaveAttribute('href', '/help/contractor/clients');
		await render(PageInLayout, { page: HelpPage, pageProperties: { page: folded.find(({ path }) => path === '/help/contractor/clients') } } as never);
		await expect.element(testPage.getByRole('main').getByRole('link', { name: "A Client's page", exact: true })).toHaveAttribute('href', '/help/contractor/a-clients-page');
	});

	it('lists a reader’s pages', async () => {
		await open('/help/contractor');
		await expect.element(testPage.getByRole('listitem').filter({ hasText: "See the Clients you're on." })).toBeVisible();
	});

	it('gives a shared page no reader', async () => {
		await open('/help/signing-in');
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Signing in' })).toBeVisible();
		expect(testPage.getByRole('navigation', { name: 'How I work' }).query()).toBeNull();
	});

});

describe('what search engines are told', () => {
	it.each([
		['/help', 'https://doula.cloud/help'],
		['/help/contractor/staff', 'https://doula.cloud/help/run-a-team/staff'],
		['/help/signing-in', 'https://doula.cloud/help/signing-in']
	])('names the canonical address on %s, in the link and in the structured data', async (path, canonical) => {
		await open(path);
		expect(head('link[rel="canonical"]')?.getAttribute('href')).toBe(canonical);
		const html = document.head.getHTML();
		expect(html).toContain(`"url":"${canonical}"`);
		expect(structuredDataProblems('help.html', html)).toEqual([]);
	});

	it('keeps a section with no reader out, with no structured data', async () => {
		await open('/help/clients');
		expect(head('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow');
		expect(head('script[type="application/ld+json"]')).toBeNull();
	});
});
