import { page as testPage } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { billPage, hubPage, jurisdictionPage, jurisdictions, type TrackedBill } from '#lib/legislation.js';
import { searchPages } from '#lib/searchPages.js';
import PageInLayout from '../PageInLayout.svelte';
import { expectTheSiteFooter } from '../siteFooter.expect.js';
import BillPage from './[place]/[bill]/+page.svelte';
import PlacePage from './[place]/+page.svelte';
import Page from './+page.svelte';
import { legislation, snapshot } from './data.js';
import { fixtureSnapshot, trackedBill } from './fixture.js';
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
		const headers = testPage.getByRole('columnheader').elements().map((cell) => cell.textContent);
		expect(headers).toEqual(['Place', 'Open', 'Law', 'Ended']);
		const newYork = testPage.getByRole('row').filter({ hasText: 'New York' }).getByRole('cell').elements();
		expect(newYork.map((cell) => cell.textContent)).toEqual(['1', '0', '1']);
		expect(newYork[1]?.classList.contains('zero')).toBe(true);
		await expect.element(testPage.getByText('Law counts the bills that became law')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'New York S8622' }))
			.toHaveAttribute('href', '/doula-legislation/new-york/s8622-2025');
		await expect.element(testPage.getByText(/has been found in Alabama, Alaska/)).toBeVisible();
		await expect.element(testPage.getByRole('listitem').filter({ hasText: 'New York S8622' })).toHaveTextContent('requires a report: ');
		await expect
			.element(testPage.getByRole('link', { name: 'LegiScan', exact: true }))
			.toHaveAttribute('href', 'https://legiscan.com/?utm_source=doula.cloud&utm_medium=referral');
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

describe('/doula-legislation/<place> (#3256)', () => {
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

	it('leads with the open bills, one line each, linked to the bill', async () => {
		await renderPlace(ny);
		await expect.element(testPage.getByRole('heading', { level: 1, name: 'Bills about doulas in New York' })).toBeVisible();
		expect(robots()).toBe('index, follow');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Open', exact: true })).toBeVisible();
		const line = testPage.getByRole('listitem').filter({ hasText: 'S8622' });
		await expect.element(line).toHaveTextContent(
			'S8622 S8622: Establishes a study regarding doula friendly work spaces; requires a report Passed both chambers, not yet law, June 2, 2026'
		);
		await expect
			.element(line.getByRole('link', { name: 'S8622: Establishes a study regarding doula friendly work spaces; requires a report' }))
			.toHaveAttribute('href', '/doula-legislation/new-york/s8622-2025');
		const bars = line.element().querySelectorAll(':scope .track span');
		expect([...bars].map((bar) => bar.classList.contains('done'))).toEqual([true, true, true, false]);
		await expectTheSiteFooter();
	});

	it("puts a bill's summary under its title", async () => {
		const bill = fixtureSnapshot.bills.at(0);
		if (bill === undefined) throw new Error('fixture bill missing');
		const place = jurisdictions([{ ...bill, summary: { text: 'Would study doula-friendly hospitals.' } }], {}).at(0);
		await renderPlace(place);
		const line = testPage.getByRole('listitem').filter({ hasText: 'S8622' });
		await expect.element(line.getByText('Would study doula-friendly hospitals.')).toBeVisible();
	});

	it('shows a replaced bill as one line under the bill that replaced it, not as its own entry', async () => {
		const [place] = jurisdictions(
			[
				trackedBill({ id: 5665, number: 'S5665B', companions: [{ kind: 'replaces', id: 7332, number: 'A7332' }] }),
				trackedBill({
					id: 7332,
					number: 'A7332',
					lastAction: { date: '2026-06-03', action: 'SUBSTITUTED BY S5665B' },
					companions: [{ kind: 'replaced-by', id: 5665, number: 'S5665B' }]
				}),
				trackedBill({
					id: 7,
					number: 'XB7',
					lastAction: { date: '2026-06-04', action: 'X' },
					companions: [{ kind: 'replaces', id: 8, number: 'XB8' }]
				}),
				// eslint-disable-next-line unicorn/no-null -- the snapshot is JSON, and a bill with no history has a null last action
				trackedBill({ id: 8, number: 'XB8', lastAction: null })
			],
			{}
		);
		await renderPlace(place);
		await expect
			.element(testPage.getByText("This bill replaced A7332, the Assembly's version, on June 3, 2026."))
			.toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'A7332', exact: true })).toHaveAttribute(
			'href',
			'/doula-legislation/new-york/a7332-2025'
		);
		expect(testPage.getByRole('link', { name: /^A7332:/ }).query()).toBeNull();
		await expect.element(testPage.getByText('This bill replaced XB8.')).toBeVisible();
	});

	it('shows live same-as companions as one entry with both numbers', async () => {
		const [place] = jurisdictions(
			[
				trackedBill({ id: 1, number: 'S1', companions: [{ kind: 'same-as', id: 2, number: 'A2' }] }),
				trackedBill({ id: 2, number: 'A2', companions: [{ kind: 'same-as', id: 1, number: 'S1' }] })
			],
			{}
		);
		await renderPlace(place);
		await expect.element(testPage.getByRole('link', { name: 'A2', exact: true })).toHaveAttribute(
			'href',
			'/doula-legislation/new-york/a2-2025'
		);
		expect(testPage.getByRole('link', { name: /^A2:/ }).query()).toBeNull();
		await expect.element(testPage.getByRole('link', { name: /^S1:/ })).toBeVisible();
		await expect.element(testPage.getByText("The Assembly's version is A2.")).toBeVisible();
	});

	it('says "Same as" when the companion number does not name a chamber', async () => {
		const [place] = jurisdictions(
			[
				trackedBill({ id: 1, number: 'S1', companions: [{ kind: 'same-as', id: 2, number: 'XB2' }] }),
				trackedBill({ id: 2, number: 'XB2', companions: [{ kind: 'same-as', id: 1, number: 'S1' }] })
			],
			{}
		);
		await renderPlace(place);
		await expect.element(testPage.getByText('Same as XB2.')).toBeVisible();
	});

	it('counts each group in a strip of links to it', async () => {
		await renderPlace(ny);
		await expect.element(testPage.getByRole('link', { name: '1 Open' })).toHaveAttribute('href', '#open');
		await expect.element(testPage.getByRole('link', { name: '1 Ended' })).toHaveAttribute('href', '#ended');
		expect(testPage.getByRole('link', { name: /Became law/ }).query()).toBeNull();
	});

	it('folds the bills that ended, and says which session each is from', async () => {
		await renderPlace(ny);
		const summary = testPage.getByText('Ended 1 bill');
		await expect.element(summary).toBeVisible();
		expect(summary.element().closest('details')?.open).toBe(false);
		expect(testPage.getByRole('link', { name: /S7780A:/ }).query()).toBeNull();
		await summary.click();
		await expect.element(testPage.getByRole('link', { name: /S7780A:/ })).toBeVisible();
		await expect
			.element(testPage.getByRole('listitem').filter({ hasText: 'S7780A' }))
			.toHaveTextContent('Passed one chamber (2023-2024 session)');
	});

	it('folds the bills that mention doulas only in their text', async () => {
		await renderPlace(ny);
		const summary = testPage.getByText('Bills that mention doulas only in their text 1');
		await expect.element(summary).toBeVisible();
		expect(summary.element().closest('details')?.open).toBe(false);
		expect(testPage.getByRole('link', { name: /S100:/ }).query()).toBeNull();
		await summary.click();
		await expect.element(testPage.getByRole('link', { name: /S100:/ })).toBeVisible();
	});

	it('groups what became law and what was adopted, and skips a group with nothing in it', async () => {
		const law = trackedBill({ id: 20, number: 'S20', stage: 'law' });
		const adopted = trackedBill({ id: 21, number: 'R21', stage: 'adopted', final: true });
		const place = jurisdictions([law, adopted], {}).at(0);
		await renderPlace(place);
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Became law' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Adopted' })).toBeVisible();
		expect(testPage.getByRole('heading', { level: 2, name: 'Open', exact: true }).query()).toBeNull();
		expect(testPage.getByText(/Ended ·/).query()).toBeNull();
		await expect.element(testPage.getByRole('link', { name: '1 Became law' })).toHaveAttribute('href', '#law');
		await expect.element(testPage.getByRole('link', { name: '1 Adopted' })).toHaveAttribute('href', '#adopted');
	});

	it('keeps a place out of search when its bills only mention doulas, and says so', async () => {
		const onlyMentions = jurisdictions(
			fixtureSnapshot.bills.filter((bill) => bill.number === 'S100'),
			{}
		);
		await renderPlace(onlyMentions[0]);
		await expect.element(testPage.getByText('No bill here has doulas in its title or summary.')).toBeVisible();
		expect(robots()).toBe('noindex, follow');
	});

	it('says how many bills are folded when there are several', async () => {
		const budget = fixtureSnapshot.bills.find((bill) => bill.number === 'S100');
		if (budget === undefined) throw new Error('fixture budget missing');
		const ended = { ...budget, id: 103, number: 'S103', description: 'Doula study.', stage: 'failed' as const, final: true };
		const [place] = jurisdictions(
			[budget, { ...budget, id: 101, number: 'S101' }, ended, { ...ended, id: 104, number: 'S104' }],
			{}
		);
		await renderPlace(place);
		await expect.element(testPage.getByText('Bills that mention doulas only in their text 2')).toBeVisible();
		await expect.element(testPage.getByText('Ended 2 bills')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: '2 Ended' })).toBeVisible();
	});

	it('draws no bars beside a bill that failed', async () => {
		const bill = fixtureSnapshot.bills.at(0);
		if (bill === undefined) throw new Error('fixture bill missing');
		const place = jurisdictions([{ ...bill, stage: 'failed', final: true }], {}).at(0);
		await renderPlace(place);
		await testPage.getByText('Ended 1 bill').click();
		await expect.element(testPage.getByText(/^Failed/)).toBeVisible();
		expect(document.querySelector('.track')).toBeNull();
	});

	it('links Congress for the places it is not', async () => {
		await renderPlace(us);
		await expect.element(testPage.getByRole('link', { name: 'HB5: Doulas for All Act' })).toHaveAttribute(
			'href',
			'/doula-legislation/federal/hb5-2025'
		);
	});
});

describe('/doula-legislation/<place>/<bill> (#3256)', () => {
	const [us, ny] = places;

	function renderBill(place: (typeof places)[number] | undefined, number: string) {
		const bill = place?.bills.find((candidate) => candidate.number === number);
		if (place === undefined || bill === undefined) throw new Error('fixture bill missing');
		return render(PageInLayout, {
			page: BillPage,
			pageProperties: {
				data: {
					place,
					bill,
					page: billPage(place, bill, fixtureSnapshot),
					placePage: jurisdictionPage(place, fixtureSnapshot),
					source: fixtureSnapshot.source
				},
				params: { place: place.slug, bill: bill.slug }
			}
		} as never);
	}

	it('has its place above it in its breadcrumb data (#4336)', async () => {
		await renderBill(ny, 'S8622');
		expect(document.head.querySelector('script[type="application/ld+json"]')?.textContent).toContain(
			'"position":3,"name":"Bills about doulas in New York"'
		);
	});

	it("shows the stage, last action, sponsor, history newest first and the legislature's link", async () => {
		await renderBill(ny, 'S8622');
		await expect
			.element(
				testPage.getByRole('heading', {
					level: 1,
					name: 'New York S8622: Establishes a study regarding doula friendly work spaces; requires a report'
				})
			)
			.toBeVisible();
		expect(robots()).toBe('index, follow');
		await expect
			.element(testPage.getByRole('heading', { level: 2, name: 'Where it stands: Passed both chambers, not yet law' }))
			.toBeVisible();
		const rungs = testPage.getByRole('list').filter({ hasText: 'Introduced' }).getByRole('listitem').elements();
		expect(rungs.map((rung) => rung.classList.contains('done'))).toEqual([true, true, true, false]);
		expect(rungs.map((rung) => rung.hasAttribute('aria-current'))).toEqual([false, false, true, false]);
		await expect.element(testPage.getByText('December 4, 2026').first()).toBeVisible();
		const facts = testPage.getByRole('term').elements().map((term) => term.textContent);
		expect(facts).toEqual(['Last action', 'Sponsor', 'Session']);
		await expect.element(testPage.getByText('2025-2026 General Assembly')).toBeVisible();
		await expect.element(testPage.getByText('DELIVERED TO GOVERNOR').first()).toBeVisible();
		await expect.element(testPage.getByText('Samra Brouk (D)')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: "Read S8622 on the legislature's site" }))
			.toHaveAttribute(
				'href',
				'https://www.nysenate.gov/legislation/bills/2025/S8622?utm_source=doula.cloud&utm_medium=referral'
			);
		await expect.element(testPage.getByRole('link', { name: 'All the bills in New York' })).toHaveAttribute(
			'href',
			'/doula-legislation/new-york'
		);
		const steps = testPage.getByRole('list').filter({ hasText: 'PASSED ASSEMBLY' }).getByRole('listitem').elements();
		expect(steps.map((step) => step.textContent.trim())).toEqual([
			'December 4, 2026 DELIVERED TO GOVERNOR',
			'June 2, 2026 PASSED ASSEMBLY'
		]);
		await expectTheSiteFooter();
	});

	it('falls back to LegiScan without an official link, and skips what a bill lacks, even its history', async () => {
		const old = fixtureSnapshot.bills.find((bill) => bill.number === 'S7780A');
		if (old === undefined) throw new Error('fixture bill missing');
		const [place] = jurisdictions(
			[Object.fromEntries(Object.entries(old).filter(([key]) => !key.startsWith('history'))) as TrackedBill],
			{}
		);
		await renderBill(place, 'S7780A');
		await expect.element(testPage.getByRole('link', { name: 'Read S7780A on LegiScan' })).toBeVisible();
		await expect.element(testPage.getByText('2023-2024 General Assembly, adjourned')).toBeVisible();
		const text = document.body.textContent;
		expect(text).not.toContain('Last action');
		expect(text).not.toContain('Sponsor');
		expect(testPage.getByRole('heading', { level: 2, name: 'History' }).query()).toBeNull();
	});

	it('draws no steps for a bill that failed, only the date it stopped, and no bars on its line', async () => {
		const bill = fixtureSnapshot.bills.at(0);
		if (bill === undefined) throw new Error('fixture bill missing');
		const place = jurisdictions([{ ...bill, stage: 'failed', final: true }], {}).at(0);
		await renderBill(place, 'S8622');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Where it stands: Failed' })).toBeVisible();
		await expect.element(testPage.getByText(/^Since /)).toBeVisible();
		expect(testPage.getByText('Introduced', { exact: true }).query()).toBeNull();
	});

	it('says nothing of a date when a failed bill has none', async () => {
		const bill = fixtureSnapshot.bills.at(0);
		if (bill === undefined) throw new Error('fixture bill missing');
		// eslint-disable-next-line unicorn/no-null -- the snapshot writes null for a missing date
		const place = jurisdictions([{ ...bill, stage: 'failed', final: true, stageDate: null }], {}).at(0);
		await renderBill(place, 'S8622');
		expect(testPage.getByText(/^Since /).query()).toBeNull();
	});

	it('names several sponsors', async () => {
		await renderBill(us, 'HB5');
		await expect.element(testPage.getByText('A Member (D), B Member (R)')).toBeVisible();
		await expect.element(testPage.getByRole('term').filter({ hasText: 'Sponsors' })).toBeVisible();
	});

	it('says when only some of the history is kept', async () => {
		const bill = fixtureSnapshot.bills.at(0);
		if (bill === undefined) throw new Error('fixture bill missing');
		const place = jurisdictions([{ ...bill, historyCount: 70 }], {}).at(0);
		await renderBill(place, 'S8622');
		await expect
			.element(testPage.getByText("These are the latest 2 of 70 actions. The legislature's page has the rest."))
			.toBeVisible();
	});

	it('shows the note, and noindexes a bill that only mentions doulas, saying so', async () => {
		const [, budgetPlace] = jurisdictions(fixtureSnapshot.bills, { 'NY S100 2025': { note: 'About the budget.' } });
		await renderBill(budgetPlace, 'S100');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Summary' })).toBeVisible();
		await expect.element(testPage.getByText('About the budget.')).toBeVisible();
		await expect.element(testPage.getByText('This bill mentions doulas only in its text, not in its title.')).toBeVisible();
		expect(robots()).toBe('noindex, follow');
	});

	it("shows software's summary and impact under the same heading", async () => {
		const bill = fixtureSnapshot.bills.at(0);
		if (bill === undefined) throw new Error('fixture bill missing');
		const impact = 'Nothing changes for doulas in New York right away; the state would first study it.';
		const place = jurisdictions([{ ...bill, summary: { text: 'Would study doula-friendly hospitals.', impact } }], {}).at(0);
		await renderBill(place, 'S8622');
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Summary' })).toBeVisible();
		await expect.element(testPage.getByText('Would study doula-friendly hospitals.')).toBeVisible();
		await expect.element(testPage.getByText(`Impact: ${impact}`)).toBeVisible();
	});

	it('leaves the impact line out when the text did not make it clear', async () => {
		const bill = fixtureSnapshot.bills.at(0);
		if (bill === undefined) throw new Error('fixture bill missing');
		// eslint-disable-next-line unicorn/no-null -- the snapshot writes null for an impact the text did not make clear
		const place = jurisdictions([{ ...bill, summary: { text: 'Funds a program.', impact: null } }], {}).at(0);
		await renderBill(place, 'S8622');
		await expect.element(testPage.getByText('Funds a program.')).toBeVisible();
		expect(testPage.getByText(/^Impact:/).query()).toBeNull();
	});
});
