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
const head = (selector: string) => document.head.querySelector(selector);

describe('a section in one reader’s version', () => {
	it('has the tabs, the title, its line, the screen, a part for each marker, then what to read next', async () => {
		await testPage.viewport(1280, 900);
		await open('/help/run-a-team/clients');
		expect(links('Show me Help for how I work')).toEqual(['/help/run-a-team/clients', '/help/contractor/clients']);
		await expect.element(testPage.getByRole('link', { name: 'I run a team Owner or Admin' })).toHaveAttribute('aria-current', 'true');
		const headings = testPage.getByRole('main').getByRole('heading').elements();
		expect(headings.map((heading) => [heading.tagName, heading.textContent.replaceAll(/\s+/g, ' ').trim()])).toEqual([
			['H1', 'Clients'],
			['H2', 'The list'],
			['H3', 'Past Clients'],
			['H3', '1 A card'],
			['H2', '2 Add a Client'],
			['H2', 'Read next']
		]);
		await expect.element(testPage.getByText('See everyone in one list.')).toBeVisible();
		await expect.element(testPage.getByText('No Add a Client button?')).toBeVisible();
		await expect.element(testPage.getByText("Clients isn't in your menu?")).toBeVisible();
		expect(links('Read next')).toEqual(['/help/run-a-team/staff', '/help/signing-in']);
		await expect.element(testPage.getByRole('main').getByRole('link', { name: 'hello@doula.cloud' })).toHaveAttribute('href', 'mailto:hello@doula.cloud');
	});

	it('draws each number where its marker is, as a link to its part', async () => {
		await testPage.viewport(1280, 900);
		await open('/help/run-a-team/clients');
		const screen = testPage.getByAltText('The list, with two Clients.').element().getBoundingClientRect();
		const marker = testPage.getByRole('link', { name: '1, A card' });
		const box = marker.element().getBoundingClientRect();
		expect((box.x + box.width / 2 - screen.x) / screen.width).toBeCloseTo(0.2, 2);
		expect((box.y + box.height / 2 - screen.y) / screen.height).toBeCloseTo(0.5, 2);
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

	it('reaches the tabs, the menu, the markers and the links in order by keyboard', async () => {
		await testPage.viewport(1280, 900);
		await open('/help/contractor/clients');
		(testPage.getByRole('link', { name: 'I run a team Owner or Admin' }).element() as HTMLElement).focus();
		const reached: (string | null | undefined)[] = [];
		for (let step = 0; step < 9; step += 1) {
			await userEvent.tab();
			reached.push(document.activeElement?.getAttribute('href'));
		}
		expect(reached).toEqual([
			'/help/contractor/clients',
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
		(document.querySelector('summary') as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(staff).toBeVisible();
		expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
	});
});

describe('the other pages', () => {
	it('says why a section is not in a reader’s menu, under that reader’s tabs and menu', async () => {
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

	it('lists a reader’s pages', async () => {
		await open('/help/contractor');
		await expect.element(testPage.getByRole('listitem').filter({ hasText: "See the Clients you're on." })).toBeVisible();
	});

	it('gives a shared page no tabs', async () => {
		await open('/help/signing-in');
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Signing in' })).toBeVisible();
		expect(testPage.getByRole('navigation', { name: 'Show me Help for how I work' }).query()).toBeNull();
	});

	it('says a page is not written yet, on the local site', async () => {
		await open('/help/contractor/getting-started');
		await expect.element(testPage.getByText("This page isn't written yet.")).toBeVisible();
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
