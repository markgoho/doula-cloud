import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { SvelteURL } from 'svelte/reactivity';
import { FROM_BEFORE_TODAY, TOO_MANY_DAYS } from '#lib/onCall.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
// DataTable's frame needs stack-l's display:block default (primitives.css)
// to work as a container-query context, and ListPage's <center-l max="none">
// only lifts the default measure cap through the registered element -- see
// the schedule route's own spec for the full reasoning.
import '#lib/styles/app.css';
import Page from './OnCallScreen.svelte';
import { inReaderZone } from '#lib/testZone.js';
import { practiceSession, toPageState } from '../../../routeFixture.js';
import { pageState } from '#testing/routePage.js';
import { afterNavigate, goto } from '$app/navigation';
import { asContractor, asDoula, data, fixture, roster } from './page.fixture.js';
import type { OnCallPageData } from './+page.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const takeOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ takeOutcome, gotoWithOutcome: vi.fn() }));

vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	afterNavigate: vi.fn(),
	beforeNavigate: vi.fn(),
	snapshot: vi.fn()
}));

const { practiceId } = fixture.params;
const onCallPath = `/practices/${practiceId}/on-call`;

inReaderZone('America/New_York');

// Reactive, because the screen reads the address through a derived.
const setAddress = (query: string) => {
	pageState.url = new SvelteURL(`https://example.test${onCallPath}${query}`);
};

const asVariant = (variant: { pageData?: unknown }) => {
	pageState.data = variant.pageData as Record<string, unknown>;
};

const idle = (staffId: string, name: string) => ({ staffId, name, births: [], unreachable: [], isOnCallTonight: false });

const arrived =() => (vi.mocked(afterNavigate).mock.calls.at(-1)![0] as () => void)();

beforeEach(async () => {
	// Wide enough for DataTable's <table> rather than the <dl> record view
	// its content floor stacks into below 46rem (#508).
	await testPage.viewport(1440, 900);
	vi.mocked(goto).mockReset();
	vi.mocked(afterNavigate).mockReset();
	Object.assign(pageState, toPageState(fixture));
	setAddress('');
});

afterEach(() => {
	vi.restoreAllMocks();
});

function setup(properties?: Parameters<typeof render<typeof Page>>[1]) {
	return render(Page, properties ?? { data });
}

async function applyToBeforeFrom() {
	await testPage.getByRole('radio', { name: 'Choose days' }).click();
	await testPage.getByLabelText('From', { exact: true }).fill('2026-11-25');
	await testPage.getByLabelText('To', { exact: true }).fill('2026-11-20');
	await testPage.getByRole('button', { name: 'Apply' }).click();
}

const emptyData = (overrides: Partial<OnCallPageData> = {}): OnCallPageData => ({
	...data,
	roster: { ...roster, windows: [], noWindow: [], doulas: [] },
	...overrides
});

describe('the on-call roster', () => {
	it('says how many births are on call, how many need cover and who is on two at once, as the bar’s status', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('status'))
			.toHaveTextContent(
				/Showing 6 births on call from Sat\sNov\s14 to Sun\sDec\s13, nobody tonight first\. 3 need cover, 2 tonight\. 1 Doula on two births at once\./
			);
	});

	it('lists the births as a table of Client, who is on call, the days, the due date and the cover', async () => {
		await setup();

		const births = testPage.getByRole('table', { name: 'Births on call' });
		await expect.element(births).toBeVisible();
		for (const name of ['Client', 'On call', 'Days on call', 'Due', 'Cover'])
			await expect.element(births.getByRole('columnheader', { name, exact: true })).toBeVisible();
		await expect.element(births.getByRole('columnheader', { name: 'Due' })).toHaveAttribute('aria-sort', 'ascending');
	});

	it('asks for the cover order by the Cover heading; the sorted Due heading is unavailable (#2955)', async () => {
		await setup();

		const births = testPage.getByRole('table', { name: 'Births on call' });
		await expect.element(births.getByRole('columnheader', { name: 'Due' }).getByRole('button')).toHaveAttribute('aria-disabled', 'true');
		await births.getByRole('columnheader', { name: 'Cover' }).getByRole('button').click();

		expect(vi.mocked(goto).mock.lastCall![0]).toContain('order=cover');
	});

	it('opens each birth at its On call section', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Bea Okafor' }).first())
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/eng-2#on-call`);
	});

	it('draws the births on call tonight under their own heading, then the rest', async () => {
		await setup();

		await expect.element(testPage.getByText('Tonight, Sat Nov 14').first()).toBeVisible();
		await expect.element(testPage.getByText('Starting later').first()).toBeVisible();
		// A rowgroup header has no accessible role the locators reach: the table's own markup is read.
		const headings = [...document.querySelectorAll('th[scope="rowgroup"]')].map((heading) => heading.textContent?.trim());
		expect(headings).toEqual(['Tonight, Sat Nov 14', 'Starting later']);
	});

	it('says who holds tonight, and that nobody does', async () => {
		await setup();

		await expect.element(testPage.getByText('Tonight: Jo Park, covering for Ana Ruiz').first()).toBeVisible();
		await expect.element(testPage.getByText('Tonight: nobody').first()).toBeVisible();
		await expect.element(testPage.getByText('Tonight: you').first()).toBeVisible();
	});

	it('flags a Doula on two births at once beside her name, with the other birth and the days they share', async () => {
		await setup();

		await expect.element(testPage.getByText('On 2 births at once').first()).toBeVisible();
		await expect.element(testPage.getByText('Also Bea Okafor, today to Sun Nov 22').first()).toBeVisible();
	});

	it('says a birth needs cover with a badge, and says everything that is missing', async () => {
		await setup();

		await expect.element(testPage.getByText('Needs cover').first()).toBeVisible();
		await expect.element(testPage.getByText(/cannot be reached\s+Sat Nov 14, 6:00pm to Sun Nov 15, 9:00am, nobody covering/).first()).toBeVisible();
		await expect.element(testPage.getByText(/Nobody on call\s+Sun Nov 29 to Thu Dec 3/).first()).toBeVisible();
		await expect.element(testPage.getByText('Covered', { exact: true }).first()).toBeVisible();
	});

	it('names the colleague covering a gap, even on a covered birth', async () => {
		await setup();

		await expect.element(testPage.getByText(/Marguerite Okonkwo-Fitzgerald covering/).first()).toBeVisible();
	});

	it('says a birth with no Doula yet, and one with its own start', async () => {
		await setup();

		await expect.element(testPage.getByText('No Doula yet').first()).toBeVisible();
		await expect.element(testPage.getByText('On call from week 38 for this birth, not week 37.').first()).toBeVisible();
		await expect.element(testPage.getByText('On call from the day a Doula took this birth, not from week 37.').first()).toBeVisible();
	});

	it('says every birth on call tonight has a Doula holding it, on her own line when she is the only one', async () => {
		await setup();

		await expect.element(testPage.getByText('Tonight: Henrietta Oyelaran-Whitcombe').first()).toBeVisible();
	});

	it('names the Order’s first option as the result line does, by whether today is in the days shown', async () => {
		await setup();
		await expect.element(testPage.getByLabelText('Order').getByRole('option').first()).toHaveTextContent('Tonight first');
	});

	it('names it "Soonest due first" once the days shown do not include today', async () => {
		setAddress('?from=2026-11-21&to=2026-11-28');
		await setup({ data: { ...data, view: { preset: 30, chosen: { from: '2026-11-21', to: '2026-11-28' }, isMine: false, doula: '', needsCover: false, order: '' }, filters: { from: '2026-11-21', to: '2026-11-28' } } });

		await expect.element(testPage.getByLabelText('Order').getByRole('option').first()).toHaveTextContent('Soonest due first');
		await expect.element(testPage.getByRole('status')).toHaveTextContent(/, soonest due first\./);
	});

	it('says "You" where the Doula who cannot be reached is the reader, and her name to anyone else', async () => {
		await setup();

		await expect.element(testPage.getByText(/You cannot be reached\s+Sat Nov 14, 6:00pm to Sun Nov 15, 9:00am, nobody covering/).first()).toBeVisible();
		const doulas = testPage.getByRole('table', { name: 'Doulas (2)' });
		await expect.element(doulas.getByText('You', { exact: true }).first()).toBeVisible();
	});

	it('says her name to a reader who is not her', async () => {
		const session = (pageState.data as { session: object }).session;
		pageState.data = { session: { ...session, staffId: 'staff-9' } };

		await setup();

		await expect
			.element(testPage.getByText(/Persephone Vandermeulen-Achterberg, CD\(DONA\) cannot be reached\s+Sat Nov 14/).first())
			.toBeVisible();
		expect(testPage.getByText(/^You cannot be reached/).elements()).toHaveLength(0);
	});

	it('says the days on call and the due date as days, each carrying its exact day', async () => {
		await setup();

		await expect.element(testPage.getByText('Until Wed Dec 9').first()).toBeVisible();
		// An attribute has no accessible query of its own: the exact day under the words (ADR-0022).
		const due = testPage.getByRole('table', { name: 'Births on call' }).element().querySelector('time[datetime="2026-11-25"]');
		expect(due?.textContent).toBe('Wed Nov 25');
	});

	it('folds the Days row under "Days and filters" at a phone width and keeps Apply and the result line in view', async () => {
		await testPage.viewport(375, 740);
		await setup();

		const summary = testPage.getByText('Days and filters');
		await expect.element(summary).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Apply' })).toBeVisible();
		await expect.element(testPage.getByRole('status')).toBeVisible();
		const tonight = document.querySelector('input[name="days"][value="tonight"]')!;
		expect(tonight.closest('details')!.open).toBe(false);

		await summary.click();

		expect(tonight.closest('details')!.open).toBe(true);
		await expect.element(testPage.getByRole('radio', { name: 'Tonight' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: /^Later,/ })).toBeVisible();
	});

	it('names the fold for the controls it holds: "Days and order" for a contractor, "Days and filters" for a Doula offered Mine', async () => {
		await testPage.viewport(375, 740);
		asVariant(asContractor);
		const { unmount } = await setup({ data: asContractor.props!.data as OnCallPageData });
		await expect.element(testPage.getByText('Days and order')).toBeVisible();
		unmount();

		asVariant(asDoula);
		await setup();
		await expect.element(testPage.getByText('Days and filters')).toBeVisible();
	});

	it('says on a phone’s card what each date is, once, with no label read twice and no line ending on a dot', async () => {
		await testPage.viewport(375, 740);
		await setup();

		const card = testPage.getByRole('group', { name: 'Births on call' }).element().querySelector<HTMLElement>('.record')!;
		const value = (text: string) => [...card.querySelectorAll<HTMLElement>('.compact-value')].find((v) => v.textContent!.startsWith(text));
		expect(value('On call')?.textContent?.trim()).toBe('On call until Wed Dec 9');
		expect(value('Due')?.textContent?.trim()).toBe('Due Wed Nov 25');
		const hidden = [...card.querySelectorAll('.visually-hidden')].map((label) => label.textContent);
		expect(hidden).toContain('On call: ');
		expect(hidden).toContain('Cover: ');
		expect(hidden).not.toContain('Days on call: ');
		expect(hidden).not.toContain('Due: ');
		const cover = card.querySelector<HTMLElement>(':scope .compact-meta > :last-child')!;
		expect(cover.querySelector('.compact-separator')!.getBoundingClientRect().top).toBeLessThan(
			cover.querySelector('.compact-value')!.getBoundingClientRect().top + 6
		);
	});

	it('states the rule in force and, to an Owner, the way to change it', async () => {
		await setup();

		await expect
			.element(testPage.getByText('On call opens at week 37 of pregnancy and runs 14 days past the due date.'))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Change the on-call rule' }))
			.toHaveAttribute('href', `/practices/${practiceId}/settings/on-call`);
	});

	it('lists the births with no due date under their own heading, with the Doula on each', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'No days on call yet' })).toBeVisible();
		await expect
			.element(testPage.getByText("These births have no due date, so they have no on-call days. Add the due date on the birth's page."))
			.toBeVisible();
		await expect.element(testPage.getByRole('table', { name: 'Births with no days on call yet (2)' })).toBeVisible();
	});

	it('lists the Doulas as a table of who is on call for what and who cannot be reached', async () => {
		await setup();

		await expect.element(testPage.getByRole('table', { name: 'Doulas (2)' })).toBeVisible();
		for (const name of ['Doula', 'On call for', 'Cannot be reached'])
			await expect.element(testPage.getByRole('columnheader', { name, exact: true }).last()).toBeVisible();
		await expect.element(testPage.getByText('Bea Okafor, covering').first()).toBeVisible();
		await expect.element(testPage.getByText('Anne-Marie Ochieng-Whitfield and Bea Okafor, today to Sun Nov 22').first()).toBeVisible();
	});

	it('says in the Doulas table whether a gap is covered, and by whom', async () => {
		await setup();
		const doulasTable = testPage.getByRole('table', { name: 'Doulas (2)' });
		await expect.element(doulasTable.getByText(/Anne-Marie Ochieng-Whitfield, nobody covering/).first()).toBeVisible();

		const covered = {
			...data,
			roster: {
				...roster,
				windows: roster.windows.map((row) => ({
					...row,
					gaps: row.gaps.map((gap) => (gap.id === 'gap-1' ? { ...gap, coveringStaffId: 'staff-2', coveringStaffName: 'Bo Ng' } : gap))
				})),
				doulas: roster.doulas.map((doula, index) =>
					index === 0 ? { ...doula, unreachable: doula.unreachable.map((gap) => ({ ...gap, isCovered: true })) } : doula
				)
			}
		};
		await setup({ data: covered });

		await expect.element(testPage.getByRole('table', { name: 'Doulas (2)' }).last().getByText(/Anne-Marie Ochieng-Whitfield, Bo Ng covering/).first()).toBeVisible();
	});

	it('draws no table of one Doula and no flag that cannot fire', async () => {
		await setup({ data: { ...data, roster: { ...roster, doulas: roster.doulas.slice(0, 1) } } });

		expect(testPage.getByRole('heading', { name: 'Doulas' }).elements()).toHaveLength(0);
	});

	it('draws no Doulas table under Mine or a Doula', async () => {
		await setup({ data: { ...data, view: { ...data.view, doula: 'staff-1' } } });

		expect(testPage.getByRole('heading', { name: 'Doulas' }).elements()).toHaveLength(0);
	});

	it('draws no Doulas table under Needing cover, which hides births the table would still list', async () => {
		await setup({ data: { ...data, view: { ...data.view, needsCover: true } } });

		expect(testPage.getByRole('heading', { name: 'Doulas' }).elements()).toHaveLength(0);
	});

	it('names the reader as "you" in the line of Doulas on call for no birth', async () => {
		const session = (pageState.data as { session: object }).session;
		pageState.data = { session: { ...session, staffId: 'staff-99' } };

		await setup({ data: { ...data, roster: { ...roster, doulas: [...roster.doulas, idle('staff-99', 'Rue Idle'), idle('staff-98', 'Cy Idle')] } } });

		await expect.element(testPage.getByText(/^On call for no birth in these days: .*Cy Idle.* and you\.$/)).toBeVisible();
	});

	it('says "Nobody" in the On call column and "No Doula yet" beside the badge in the Cover column', async () => {
		await setup({
			data: {
				...data,
				roster: { ...roster, windows: roster.windows.map((row) => (row.noDoula ? { ...row, tonight: undefined } : row)) }
			}
		});

		const row = testPage.getByRole('table', { name: 'Births on call' }).getByRole('row').filter({ hasText: 'No Doula yet' }).first();
		await expect.element(row.getByRole('cell').nth(0)).toHaveTextContent('Nobody');
		await expect.element(row.getByRole('cell').nth(3)).toHaveTextContent(/Needs cover\s*No Doula yet/);
	});

	it('says once, under the result line, which zone the clock times are in when the Practice’s is another', async () => {
		const session = (pageState.data as { session: object }).session;
		pageState.data = { session: { ...session, timezone: 'Asia/Tokyo' } };

		await setup();

		await expect.element(testPage.getByText(/Times are in this Practice's time zone, Japan.*\./)).toBeVisible();
	});

	it('draws no zone note for a reader in the Practice’s zone', async () => {
		await setup();

		expect(testPage.getByText(/Times are in this Practice/).elements()).toHaveLength(0);
	});

	it('draws no zone note where no clock time is on the screen', async () => {
		const session = (pageState.data as { session: object }).session;
		pageState.data = { session: { ...session, timezone: 'Asia/Tokyo' } };

		await setup({
			data: {
				...data,
				roster: { ...roster, windows: roster.windows.map((row) => ({ ...row, gaps: [] })), doulas: roster.doulas.map((doula) => ({ ...doula, unreachable: [] })) }
			}
		});

		expect(testPage.getByText(/Times are in this Practice/).elements()).toHaveLength(0);
	});
});

describe('the roster’s filter bar', () => {
	it('chooses the days with the Schedule’s own control, and steps them', async () => {
		await setup();

		for (const name of ['Tonight', 'Next 7 days', 'Next 30 days', 'Choose days'])
			await expect.element(testPage.getByRole('radio', { name })).toBeVisible();
		await expect.element(testPage.getByRole('radio', { name: 'Next 30 days' })).toBeChecked();
		await expect.element(testPage.getByRole('link', { name: /^Later, Mon Dec 14 to Tue Jan 12, 2027$/ })).toBeVisible();
	});

	it('draws no Earlier at today, and Later follows the Days radios', async () => {
		await setup();

		expect(testPage.getByRole('link', { name: /^Earlier/ }).elements()).toHaveLength(0);
		expect(testPage.getByText('Earlier').elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('link', { name: /^Later, / })).toBeVisible();
	});

	it('offers the Days in the Schedule’s order, Tonight first, and applies This week as days=week', async () => {
		await setup();

		const radios = testPage.getByRole('radio').elements().map((radio) => radio.closest('label')?.textContent?.trim());
		expect(radios.slice(0, 3)).toEqual(['Tonight', 'Next 7 days', 'This week']);
		await testPage.getByRole('radio', { name: 'This week' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${onCallPath}?days=week`, { replaceState: false, reset: false }));
	});

	it('steps later without a full reload, keeping every other filter', async () => {
		setAddress('?cover=needed&days=7');
		await setup({ data: { ...data, view: { ...data.view, preset: 7, needsCover: true } } });

		await testPage.getByRole('link', { name: /^Later, / }).click();

		expect(goto).toHaveBeenCalledWith(`${onCallPath}?from=2026-11-21&to=2026-11-27&cover=needed`, undefined);
	});

	it('applies Tonight when it is chosen', async () => {
		await setup();

		await testPage.getByRole('radio', { name: 'Tonight' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${onCallPath}?days=tonight`, { replaceState: false, reset: false }));
	});

	it('offers an Owner Needing cover and the Doula, and applies them as they are chosen', async () => {
		await setup();

		await expect.element(testPage.getByRole('group', { name: 'Show only' })).toBeVisible();
		await testPage.getByRole('checkbox', { name: 'Needing cover' }).click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${onCallPath}?cover=needed`, { replaceState: false, reset: false }));
		await testPage.getByLabelText('Doula', { exact: true }).selectOptions('staff-2');
		await expect.element(testPage.getByLabelText('Doula', { exact: true })).toHaveValue('staff-2');
	});

	it('offers the order, and applies it', async () => {
		await setup();

		await testPage.getByLabelText('Order').selectOptions('cover');

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${onCallPath}?order=cover`, { replaceState: false, reset: false }));
	});

	it('offers an employed Doula Mine and the order, and neither Needing cover nor a Doula nor the rule’s link', async () => {
		asVariant(asDoula);
		await setup();

		await expect.element(testPage.getByRole('checkbox', { name: 'Mine' })).toBeVisible();
		expect(testPage.getByRole('checkbox', { name: 'Needing cover' }).elements()).toHaveLength(0);
		expect(testPage.getByLabelText('Doula', { exact: true }).elements()).toHaveLength(0);
		expect(testPage.getByRole('link', { name: 'Change the on-call rule' }).elements()).toHaveLength(0);
		await expect
			.element(testPage.getByText('On call opens at week 37 of pregnancy and runs 14 days past the due date.'))
			.toBeVisible();
	});

	it('offers a contractor the order alone, over her own births', async () => {
		asVariant(asContractor);
		await setup({ data: asContractor.props!.data as OnCallPageData });

		expect(testPage.getByRole('checkbox').elements()).toHaveLength(0);
		await expect.element(testPage.getByLabelText('Order')).toBeVisible();
		await expect.element(testPage.getByRole('table', { name: 'Doulas (1)' })).toBeVisible();
		expect(testPage.getByText(/On call for no birth in these days/).elements()).toHaveLength(0);
		expect(testPage.getByText('On 2 births at once').elements()).toHaveLength(0);
	});

	it('draws a tag for each filter, named for what pressing it does, and Clear filters', async () => {
		setAddress('?days=tonight&cover=needed&doula=staff-2&order=cover');
		await setup({ data: { ...data, view: { preset: 1, isMine: false, doula: 'staff-2', needsCover: true, order: 'cover' } } });

		await expect.element(testPage.getByRole('link', { name: 'Remove filter: Tonight' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Remove filter: Needing cover' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Remove filter: Doula that Doula' }).or(testPage.getByRole('link', { name: /^Remove filter: Doula / }))).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Clear filters' })).toHaveAttribute('href', onCallPath);
	});

	it('draws the chosen days as a tag, and the next seven days as another', async () => {
		setAddress('?from=2026-11-21&to=2026-12-05');
		await setup({ data: { ...data, view: { preset: 30, chosen: { from: '2026-11-21', to: '2026-12-05' }, isMine: false, doula: '', needsCover: false, order: '' } } });

		await expect.element(testPage.getByRole('link', { name: 'Remove filter: Days Sat Nov 21 to Sat Dec 5' })).toBeVisible();
	});

	it('removes a filter in one action', async () => {
		setAddress('?days=7');
		await setup({ data: { ...data, view: { ...data.view, preset: 7 } } });

		await testPage.getByRole('link', { name: 'Remove filter: Next 7 days' }).click();

		expect(goto).toHaveBeenCalledWith(onCallPath, undefined);
	});

	it('opens From and To on the days the choice before showed, and says the longest range before it is hit', async () => {
		await setup();

		await testPage.getByRole('radio', { name: 'Choose days' }).click();

		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveValue('2026-11-14');
		await expect.element(testPage.getByLabelText('To', { exact: true })).toHaveValue('2026-12-13');
		await expect.element(testPage.getByText('Both days are included. Up to 92 days, starting today or later.')).toBeVisible();
		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveAttribute('min', '2026-11-14');
		await expect.element(testPage.getByLabelText('To', { exact: true })).toHaveAttribute('max', '2027-02-13');
		expect(goto).not.toHaveBeenCalled();
	});

	it('navigates to the days a reader typed, keeping them in the address', async () => {
		await setup();

		await testPage.getByRole('radio', { name: 'Choose days' }).click();
		await testPage.getByLabelText('From', { exact: true }).fill('2026-11-20');
		await testPage.getByLabelText('To', { exact: true }).fill('2026-12-20');
		await testPage.getByRole('button', { name: 'Apply' }).click();

		expect(goto).toHaveBeenCalledWith(`${onCallPath}?from=2026-11-20&to=2026-12-20`, undefined);
	});

	it('answers a To before From in place, beside the fields, keeping the days typed', async () => {
		await setup();

		await applyToBeforeFrom();

		await expect.element(testPage.getByRole('alert')).toHaveTextContent('Choose a To day that is the same as the From day or later.');
		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveValue('2026-11-25');
		expect(goto).not.toHaveBeenCalled();
	});

	it('draws neither the result line nor the births while the days typed are refused', async () => {
		await setup();
		await expect.element(testPage.getByRole('status').first()).toHaveTextContent(/Showing \d+ births/);

		await applyToBeforeFrom();

		expect(testPage.getByText(/Showing \d+ births/).elements()).toHaveLength(0);
		expect(testPage.getByRole('table', { name: /^Births on call/ }).elements()).toHaveLength(0);
	});

	it('keeps From and To shut when Later lands on days no preset names, and opens them from Choose days', async () => {
		setAddress('?days=7');
		await setup({ data: { ...data, view: { ...data.view, preset: 7 } } });

		await testPage.getByRole('link', { name: /^Later, / }).click();
		pageState.url.searchParams.delete('days');
		pageState.url.searchParams.set('from', '2026-11-21');
		pageState.url.searchParams.set('to', '2026-11-27');
		arrived();

		await expect.element(testPage.getByRole('radio', { name: 'Next 7 days' })).not.toBeChecked();
		await expect.element(testPage.getByRole('radio', { name: 'Choose days' })).not.toBeChecked();
		expect(testPage.getByLabelText('From', { exact: true }).elements()).toHaveLength(0);
		await testPage.getByRole('radio', { name: 'Choose days' }).click();
		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveValue('2026-11-21');
		await expect.element(testPage.getByLabelText('To', { exact: true })).toHaveValue('2026-11-27');
	});

	it('opens From and To when the address names days no step chose', async () => {
		setAddress('?from=2026-11-21&to=2026-11-27');
		await setup({ data: { ...data, view: { ...data.view, chosen: { from: '2026-11-21', to: '2026-11-27' } } } });

		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveValue('2026-11-21');
	});

	it('names a birth’s only Doula once, on the line that says who holds tonight', async () => {
		await setup();

		const casey = roster.windows.find((row) => row.clientName === 'Casey Estrada')!;
		const doulaName = casey.onCall[0]!.name;
		const row = testPage.getByRole('row', { name: /Casey Estrada/ });
		await expect.element(row).toBeVisible();

		const text = row.element().textContent ?? '';
		expect(text).toContain(`Tonight: ${doulaName}`);
		expect(text.split(doulaName)).toHaveLength(2);
	});

	it('counts the births in the table’s caption', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('table', { name: `Births on call (${roster.windows.length})` }))
			.toBeVisible();
	});

	it('words a range over 92 days in place, and a From before today', async () => {
		await setup();

		await testPage.getByRole('radio', { name: 'Choose days' }).click();
		await testPage.getByLabelText('To', { exact: true }).fill('2027-06-01');
		await testPage.getByRole('button', { name: 'Apply' }).click();
		await expect.element(testPage.getByRole('alert')).toHaveTextContent(TOO_MANY_DAYS);

		await testPage.getByLabelText('From', { exact: true }).fill('2026-11-01');
		await testPage.getByRole('button', { name: 'Apply' }).click();
		await expect.element(testPage.getByRole('alert')).toHaveTextContent(FROM_BEFORE_TODAY);
		expect(goto).not.toHaveBeenCalled();
	});

	it('says the BFF’s refusal of the days in the same place, with the form kept and no births read', async () => {
		setAddress('?from=2026-11-14&to=2027-06-01');
		await setup({
			data: {
				view: { preset: 30, chosen: { from: '2026-11-14', to: '2027-06-01' }, isMine: false, doula: '', needsCover: false, order: '' },
				now: data.now,
				rangeErrors: { to: TOO_MANY_DAYS }
			}
		});

		await expect.element(testPage.getByRole('alert')).toHaveTextContent(TOO_MANY_DAYS);
		await expect.element(testPage.getByLabelText('To', { exact: true })).toHaveValue('2027-06-01');
		expect(testPage.getByRole('table', { name: 'Births on call' }).elements()).toHaveLength(0);
	});

	it('puts the controls back in step with the address after a move', async () => {
		setAddress('?days=7&cover=needed&order=cover');
		await setup();

		arrived();

		await expect.element(testPage.getByRole('radio', { name: 'Next 7 days' })).toBeChecked();
		await expect.element(testPage.getByRole('checkbox', { name: 'Needing cover' })).toBeChecked();
		await expect.element(testPage.getByLabelText('Order')).toHaveValue('cover');
	});
});

describe('when there is nothing to show', () => {
	it('says an empty result once, and offers the way back to the days the screen opens on', async () => {
		setAddress('?days=7');
		await setup({ data: emptyData({ view: { ...data.view, preset: 7 }, filters: { from: '2026-11-14', to: '2026-11-20' } }) });

		await expect.element(testPage.getByText('No births on call from Sat Nov 14 to Fri Nov 20.').first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show the next 30 days' })).toHaveAttribute('href', onCallPath);
	});

	it('says Needing cover found none, and offers every birth', async () => {
		setAddress('?cover=needed');
		await setup({ data: emptyData({ view: { ...data.view, needsCover: true } }) });

		await expect.element(testPage.getByText('No births need cover from Sat Nov 14 to Sun Dec 13.').first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show every birth' })).toBeVisible();
	});

	it('draws no way on when nothing is narrowed', async () => {
		await setup({ data: emptyData() });

		await expect.element(testPage.getByText('No births on call from Sat Nov 14 to Sun Dec 13.').first()).toBeVisible();
		expect(testPage.getByRole('link', { name: /^Show / }).elements()).toHaveLength(0);
	});
});

describe('while the roster is read', () => {
	it('draws the bar and a skeleton, and says what it is loading', async () => {
		await setup({});

		await expect.element(testPage.getByRole('radio', { name: 'Next 30 days' })).toBeChecked();
		await expect.element(testPage.getByRole('status', { name: 'Loading who is on call' })).toBeVisible();
		expect(testPage.getByRole('table').elements()).toHaveLength(0);
	});

	it('says what happened when the read failed, keeps the bar, and tries again', async () => {
		setAddress('?days=7');
		const onRetry = vi.fn(async () => {});
		await setup({ hasReadFailed: true, onRetry });

		await expect.element(testPage.getByText('Who is on call did not load.')).toBeVisible();
		await expect.element(testPage.getByRole('radio', { name: 'Next 7 days' })).toBeChecked();
		await testPage.getByRole('button', { name: 'Try again' }).click();

		expect(onRetry).toHaveBeenCalledOnce();
	});
});

describe('how a Doula reads it', () => {
	it('opens an employed Doula’s link on Mine, with the tag to clear it', async () => {
		asVariant({ pageData: practiceSession(['doula']) });
		pageState.data = { session: { ...practiceSession(['doula']).session, hasOtherDoulas: true } };
		setAddress('?mine=true');

		await setup({ data: { ...data, view: { ...data.view, isMine: true }, filters: { from: '2026-11-14', to: '2026-12-13', staffId: 'staff-1' } } });

		await expect.element(testPage.getByRole('link', { name: 'Remove filter: Mine' })).toBeVisible();
		await expect.element(testPage.getByRole('status')).toHaveTextContent(/Showing your 6 births on call/);
	});
});

describe('recording a time you cannot be reached (#2934)', () => {
	it('offers an Owner the act for a Doula, carrying the roster’s view and the Doula it was narrowed to', async () => {
		setAddress('?days=7&doula=staff-2');

		await setup({ data: { ...data, view: { ...data.view, preset: 7, doula: 'staff-2' } } });

		await expect
			.element(testPage.getByRole('link', { name: 'Record a time a Doula cannot be reached' }))
			.toHaveAttribute('href', `${onCallPath}/cannot-be-reached?back=days%3D7%26doula%3Dstaff-2&doula=staff-2`);
	});

	it('offers a Doula the act for herself, and a contractor too', async () => {
		asVariant(asDoula);
		const { unmount } = await setup();
		await expect.element(testPage.getByRole('link', { name: 'Record a time you cannot be reached' })).toBeVisible();
		unmount();

		asVariant(asContractor);
		await setup({ data: asContractor.props!.data as OnCallPageData });
		await expect.element(testPage.getByRole('link', { name: 'Record a time you cannot be reached' })).toBeVisible();
	});

	it('offers nobody the act who is neither a Doula nor an Owner or Admin', async () => {
		pageState.data = { session: { ...practiceSession(['bookkeeper']).session } };

		await setup();

		await expect.element(testPage.getByRole('link', { name: /cannot be reached/ })).not.toBeInTheDocument();
	});

	it('says what the act did above the title', async () => {
		takeOutcome.mockReturnValueOnce('The time you cannot be reached is recorded on 2 births.');

		await setup();

		await expect.element(testPage.getByRole('status').first()).toHaveTextContent('The time you cannot be reached is recorded on 2 births.');
	});
});

const asOnlyDoula = (hasMultipleDoulas: boolean) => {
	pageState.data = { session: { ...practiceSession(['owner', 'doula']).session, hasMultipleDoulas } };
};
const withoutGaps = (): OnCallPageData => ({
	...data,
	roster: { ...roster, windows: roster.windows.map((window) => ({ ...window, gaps: [] })) }
});
const doulaFilter = () => testPage.getByLabelText('Doula', { exact: true }).elements();
const needingCover = () => testPage.getByRole('checkbox', { name: 'Needing cover' }).elements();

describe('a Practice of one Doula (#3125)', () => {
	it('draws no Doula filter and no Needing cover when no birth has a gap', async () => {
		asOnlyDoula(false);
		await setup({ data: withoutGaps() });

		await expect.element(testPage.getByRole('table', { name: /Births on call/ })).toBeVisible();
		expect(doulaFilter()).toHaveLength(0);
		expect(needingCover()).toHaveLength(0);
		await expect.element(testPage.getByRole('radio', { name: 'Tonight' })).toBeVisible();
	});

	it('keeps Needing cover, not the Doula filter, where a birth shown has a gap', async () => {
		asOnlyDoula(false);
		await setup();

		await expect.element(testPage.getByRole('checkbox', { name: 'Needing cover' })).toBeVisible();
		expect(doulaFilter()).toHaveLength(0);
	});

	it('keeps Needing cover and the Doula filter while the address applies them, so they can be seen and cleared', async () => {
		asOnlyDoula(false);
		setAddress('?cover=needed&doula=staff-2');
		await setup({ data: { ...withoutGaps(), view: { ...data.view, needsCover: true, doula: 'staff-2' } } });

		await expect.element(testPage.getByRole('checkbox', { name: 'Needing cover' })).toBeChecked();
		await expect.element(testPage.getByLabelText('Doula', { exact: true })).toBeVisible();
	});

	it('draws both at a Practice of two Doulas, gaps or none', async () => {
		asOnlyDoula(true);
		await setup({ data: withoutGaps() });

		await expect.element(testPage.getByRole('checkbox', { name: 'Needing cover' })).toBeVisible();
		await expect.element(testPage.getByLabelText('Doula', { exact: true })).toBeVisible();
	});

	it('offers no Needing cover first order where no birth has a gap', async () => {
		asOnlyDoula(false);
		await setup({ data: withoutGaps() });

		await expect.element(testPage.getByRole('radio', { name: 'Tonight' })).toBeVisible();
		expect(testPage.getByRole('option', { name: 'Needing cover first' }).elements()).toHaveLength(0);
	});

	it('offers the Needing cover first order where a birth shown has a gap, or at two Doulas', async () => {
		asOnlyDoula(false);
		const { unmount } = await setup();
		await expect.element(testPage.getByRole('option', { name: 'Needing cover first' })).toBeInTheDocument();
		unmount();

		asOnlyDoula(true);
		await setup({ data: withoutGaps() });
		await expect.element(testPage.getByRole('option', { name: 'Needing cover first' })).toBeInTheDocument();
	});

	it('keeps the Needing cover first order while the address applies it', async () => {
		asOnlyDoula(false);
		setAddress('?order=cover');
		await setup({ data: { ...withoutGaps(), view: { ...data.view, order: 'cover' } } });

		await expect.element(testPage.getByRole('option', { name: 'Needing cover first' })).toBeInTheDocument();
	});

	it('says the act in the second person to the Practice’s only Doula, and about a Doula where there are two', async () => {
		asOnlyDoula(false);
		const { unmount } = await setup({ data: withoutGaps() });
		await expect.element(testPage.getByRole('link', { name: 'Record a time you cannot be reached' })).toBeVisible();
		unmount();

		asOnlyDoula(true);
		await setup({ data: withoutGaps() });
		await expect.element(testPage.getByRole('link', { name: 'Record a time a Doula cannot be reached' })).toBeVisible();
	});

	it('draws no line of Doulas on call for no birth when it could only name the reader', async () => {
		asOnlyDoula(false);
		const [first] = roster.doulas;
		await setup({ data: { ...data, roster: { ...roster, doulas: [first!, idle('staff-1', 'Me Idle')] } } });

		await expect.element(testPage.getByRole('heading', { name: 'Doulas' })).toBeVisible();
		expect(testPage.getByText(/On call for no birth/).elements()).toHaveLength(0);
	});
});
