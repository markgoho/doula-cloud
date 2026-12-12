import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { hubPage, jurisdictionPage, jurisdictions } from '#lib/legislation.js';
import { searchPages } from '#lib/searchPages.js';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import PlacePage from './[place]/+page.svelte';
import Page from './+page.svelte';
import { legislation, snapshot } from './data.js';
import { fixtureSnapshot } from './fixture.js';
import Hub from './Hub.svelte';
import definition from './search.js';

const places = jurisdictions(fixtureSnapshot.bills, {});
const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content');

describe('/doula-legislation (#3242)', () => {
	it('is listed in the sitemap and on /resources only once a snapshot exists', () => {
		expect(definition).toBeUndefined();
		expect(searchPages.map((page) => page.path)).not.toContain('/doula-legislation');
	});

	it('with no snapshot, as in a pull request build, says the check has not run and is noindexed', async () => {
		expect(snapshot).toBeUndefined();
		expect(legislation).toEqual([]);
		await render(PageInLayout, { page: Page });
		await expect.element(testPage.getByText("The first weekly check hasn't run yet")).toBeVisible();
		expect(robots()).toBe('noindex, nofollow');
		await expectTheSiteFooter();
	});

	it('with a snapshot, links every place, the latest actions, and credits LegiScan', async () => {
		await render(Hub, { page: hubPage(fixtureSnapshot), snapshot: fixtureSnapshot, legislation: places });
		expect(robots()).toBe('index, follow');
		await expect.element(testPage.getByText('December 14, 2026').first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Congress', exact: true })).toHaveAttribute(
			'href',
			'/doula-legislation/federal'
		);
		const newYork = testPage.getByRole('listitem').filter({ hasText: 'New York:' });
		await expect.element(newYork).toHaveTextContent('New York: 2 bills about doulas, 1 more that only mentions them');
		await expect.element(testPage.getByRole('listitem').filter({ hasText: 'Congress:' })).toHaveTextContent(
			'Congress: 1 bill about doulas'
		);
		await expect
			.element(testPage.getByRole('link', { name: 'New York S8622' }))
			.toHaveAttribute('href', '/doula-legislation/new-york#bill-8622');
		await expect.element(testPage.getByText(/has been found in Alabama, Alaska/)).toBeVisible();
		await expect.element(testPage.getByRole('listitem').filter({ hasText: 'New York S8622' })).toHaveTextContent('requires a report: ');
		await expect
			.element(testPage.getByRole('link', { name: 'Creative Commons Attribution 4.0' }))
			.toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
	});

	it('leaves out the latest actions and the quiet places when there are none', async () => {
		await render(Hub, { page: hubPage(fixtureSnapshot), snapshot: { ...fixtureSnapshot, bills: [] }, legislation: [] });
		await expect.element(testPage.getByRole('heading', { name: 'Congress and the states', exact: true })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'The latest actions' }).query()).toBeNull();
	});
});

describe('/doula-legislation/<place> (#3242)', () => {
	const [us, ny] = places;

	function renderPlace(place: (typeof places)[number] | undefined) {
		if (place === undefined) throw new Error('fixture place missing');
		return render(PageInLayout, {
			page: PlacePage,
			pageProperties: {
				data: {
					place,
					page: jurisdictionPage(place, fixtureSnapshot),
					source: fixtureSnapshot.source,
					checkedOn: fixtureSnapshot.checkedOn
				},
				params: { place: place.slug }
			}
		} as never);
	}

	it("shows each bill's stage, last action, sponsor and the legislature's link, newest session first", async () => {
		await renderPlace(ny);
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Bills about doulas in New York' })).toBeVisible();
		expect(robots()).toBe('index, follow');
		const sections = testPage.getByRole('heading', { level: 2 }).elements().map((heading) => heading.textContent);
		expect(sections.slice(0, 2)).toEqual(['2025-2026 General Assembly', '2023-2024 General Assembly']);
		const bill = testPage.getByRole('article').filter({ hasText: 'S8622:' });
		await expect.element(bill).toHaveTextContent(/Stage\s*Passed both chambers, not yet law, June 2, 2026/);
		await expect.element(bill).toHaveTextContent(/Last action\s*DELIVERED TO GOVERNOR, December 4, 2026/);
		await expect.element(bill).toHaveTextContent(/Sponsor\s*Samra Brouk \(D\)/);
		await expect
			.element(bill.getByRole('link', { name: "Read S8622 on the legislature's site" }))
			.toHaveAttribute(
				'href',
				'https://www.nysenate.gov/legislation/bills/2025/S8622?utm_source=doula.cloud&utm_medium=referral'
			);
		await expect.element(testPage.getByText('This session has adjourned.')).toBeVisible();
		await expectTheSiteFooter();
	});

	it('folds the bills that mention doulas only in their text', async () => {
		await renderPlace(ny);
		const summary = testPage.getByText('1 more bill mentions doulas only in its text');
		await expect.element(summary).toBeVisible();
		expect(summary.element().closest('details')?.open).toBe(false);
		expect(testPage.getByRole('heading', { name: /S100:/ }).query()).toBeNull();
		await summary.click();
		await expect.element(testPage.getByRole('heading', { name: /S100:/ })).toBeVisible();
	});

	it('falls back to LegiScan without an official link, and skips what a bill lacks', async () => {
		await renderPlace(ny);
		const old = testPage.getByRole('article').filter({ hasText: 'S7780A:' });
		await expect.element(old.getByRole('link', { name: 'Read S7780A on LegiScan' })).toBeVisible();
		await expect.element(old).toHaveTextContent(/Stage\s*Passed one chamber/);
		expect(old.element().textContent).not.toContain('Last action');
		expect(old.element().textContent).not.toContain('Sponsor');
	});

	it('names several sponsors', async () => {
		await renderPlace(us);
		await expect.element(testPage.getByRole('article')).toHaveTextContent(/Sponsors\s*A Member \(D\), B Member \(R\)/);
	});

	it('keeps a place out of search when its bills only mention doulas, and says so per session', async () => {
		const onlyMentions = jurisdictions(
			fixtureSnapshot.bills.filter((bill) => bill.number === 'S100' || bill.number === 'S9'),
			{}
		);
		await renderPlace(onlyMentions[0]);
		await expect.element(testPage.getByText('No bill in this session has doulas in its title or summary.')).toBeVisible();
		expect(robots()).toBe('noindex, follow');
	});

	it('says how many bills are folded when there are several', async () => {
		const budget = fixtureSnapshot.bills.find((bill) => bill.number === 'S100');
		if (budget === undefined) throw new Error('fixture budget missing');
		const [place] = jurisdictions([budget, { ...budget, id: 101, number: 'S101' }], {});
		await renderPlace(place);
		await expect.element(testPage.getByText('2 more bills mention doulas only in their text')).toBeVisible();
	});
});
