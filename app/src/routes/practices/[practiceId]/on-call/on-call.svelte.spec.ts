import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { SvelteURL } from 'svelte/reactivity';
import { FROM_BEFORE_TODAY, ON_CALL_READ, TOO_MANY_DAYS } from '#lib/onCall.js';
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
import { afterNavigate, goto, invalidate } from '$app/navigation';
import { apiFetchWithSession } from '#lib/api.js';
import { asContractor, asDoula, data, fixture, roster } from './page.fixture.js';
import type { OnCallPageData } from './+page.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const takeOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ takeOutcome, gotoWithOutcome: vi.fn() }));
vi.mock('#lib/api.js', () => ({ apiFetchWithSession: vi.fn() }));

vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	afterNavigate: vi.fn(),
	beforeNavigate: vi.fn(),
	invalidate: vi.fn(),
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

const soloDoula = roster.doulas[0]!;
const soloData: OnCallPageData = {
	...data,
	roster: {
		...roster,
		windows: [
			{
				...roster.windows[1]!,
				onCall: [{ staffId: soloDoula.staffId, name: soloDoula.name, from: '2026-11-01', to: '2026-12-04', narrowed: false }],
				gaps: [
					{
						id: 'away-1',
						engagementId: 'eng-2',
						staffId: soloDoula.staffId,
						staffName: soloDoula.name,
						startsAt: '2026-11-24T05:00:00Z',
						endsAt: '2026-11-26T05:00:00Z'
					}
				],
				tonight: { holders: [{ staffId: soloDoula.staffId, name: soloDoula.name }], isNobody: false }
			}
		],
		noWindow: [],
		doulas: [soloDoula]
	}
};

describe('the on-call roster', () => {
	it('counts what needs a Doula, then the births', async () => {
		await setup();

		const chips = testPage.getByRole('list').filter({ hasText: 'uncovered tonight' });
		await expect.element(chips).toHaveTextContent(/2 uncovered tonight/);
		await expect.element(chips).toHaveTextContent(/\d+ gaps? ahead/);
		await expect.element(chips).toHaveTextContent(/6 births/);
	});

	it('says the days it shows, in short, as the bar’s status', async () => {
		await setup();

		await expect.element(testPage.getByRole('status')).toHaveTextContent(/Sat Nov 14 to Sun Dec 13/);
	});

	it('draws each birth as one bar on the same days, named for the Client and the due date', async () => {
		await setup();

		const births = testPage.getByRole('list', { name: 'Births on call (6)' });
		await expect.element(births).toBeVisible();
		await expect.element(births.getByRole('group', { name: 'Bea Okafor, Due Nov 20' })).toBeVisible();
		await expect.element(births.getByRole('group', { name: 'Casey Estrada, Due Dec 12' })).toBeVisible();
	});

	it('opens each birth at its On call section, with the weeks along under the name', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Bea Okafor' }).first())
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/eng-2#on-call`);
		await expect.element(testPage.getByText('38 weeks').first()).toBeVisible();
	});

	it('says in words who is on call for each stretch, and where nobody is', async () => {
		await setup();

		await expect.element(testPage.getByText('Nobody on call, Nov 14 to Dec 13').first()).toBeInTheDocument();
		await expect.element(testPage.getByText(/Jo Park on call, covering/).first()).toBeInTheDocument();
	});

	it('says the rule in force and, to an Owner, the way to change it', async () => {
		await setup();

		await expect.element(testPage.getByText(/On call opens at week 37 of pregnancy and runs 14 days past the due date\./)).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Change the on-call rule' }))
			.toHaveAttribute('href', `/practices/${practiceId}/settings/on-call`);
	});

	it('says a birth’s own start under its bar', async () => {
		await setup();

		await expect.element(testPage.getByText(/not from week 38|from week 38/).first()).toBeVisible();
	});

	it('lists the births with no due date under their own heading, with the Doula on each', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'No due date yet' })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Wilhelmina Featherstonehaugh-Pemberton' })).toBeVisible();
		await expect.element(testPage.getByText('No Doula yet')).toBeVisible();
	});

	it('lists the Doulas with what each is on, who is on call tonight, who is on two at once and who is free', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Doulas' })).toBeVisible();
		await expect.element(testPage.getByText('On call tonight').first()).toBeVisible();
		await expect.element(testPage.getByText('On 2 births at once').first()).toBeVisible();
		await expect.element(testPage.getByText('Free').first()).toBeVisible();
		await expect.element(testPage.getByText(/Away .*, Anne-Marie Ochieng-Whitfield, nobody covering/)).toBeVisible();
	});

	it('draws no list of Doulas under Mine or a Doula, which narrow the births it would count', async () => {
		await setup({ data: { ...data, view: { ...data.view, isMine: true } } });

		expect(testPage.getByRole('heading', { name: 'Doulas' }).elements()).toHaveLength(0);
	});

	it('draws no list of Doulas for one Doula', async () => {
		await setup({ data: { ...data, roster: { ...roster, doulas: roster.doulas.slice(0, 1) } } });

		expect(testPage.getByRole('heading', { name: 'Doulas' }).elements()).toHaveLength(0);
	});

	it('draws no list of Doulas under Needing cover, which hides births it would still list', async () => {
		await setup({ data: { ...data, view: { ...data.view, needsCover: true } } });

		expect(testPage.getByRole('heading', { name: 'Doulas' }).elements()).toHaveLength(0);
	});

	it('says once, under the days, which zone the clock times are in when the Practice’s is another', async () => {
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

		await setup({ data: { ...data, roster: { ...roster, doulas: roster.doulas.map((doula) => ({ ...doula, unreachable: [] })) } } });

		expect(testPage.getByText(/Times are in this Practice/).elements()).toHaveLength(0);
	});
});

describe('filling a gap', () => {
	it('offers an Owner “Add a Doula” on each birth with a gap, and opens the drawer of available Doulas on the birth', async () => {
		vi.mocked(apiFetchWithSession).mockRejectedValue(new Error('offline'));
		await setup();

		await testPage.getByRole('button', { name: 'Add a Doula, Anne-Marie Ochieng-Whitfield' }).first().click();

		await expect.element(testPage.getByRole('dialog', { name: 'Anne-Marie Ochieng-Whitfield' })).toBeVisible();
	});

	it('reads the roster again once a Doula is put on call', async () => {
		vi.mocked(apiFetchWithSession).mockImplementation(async (path: string, init?: RequestInit) => {
			if (init?.method === 'PUT' || init?.method === 'POST') return Response.json({});
			if (path.includes('/engagements/')) return Response.json({ gaps: [], doulas: [] });
			if (path.includes('/staff')) {
				return Response.json({
					members: [{ staffId: 'bethany', name: 'Bethany Kroll', email: '', roles: ['doula'], employmentType: 'employee', workState: '', workStateReportedAt: '', hasNpi: false }],
					invitations: { items: [], hasMore: false }
				});
			}
			return Response.json({ from: '2026-11-14', to: '2026-12-13', today: '2026-11-14', windows: [], noWindow: [], doulas: [] });
		});
		await setup();

		await testPage.getByRole('button', { name: 'Add a Doula, Anne-Marie Ochieng-Whitfield' }).first().click();
		await testPage.getByRole('button', { name: 'Put on call, Bethany Kroll' }).click();

		await vi.waitFor(() => expect(invalidate).toHaveBeenCalledWith(ON_CALL_READ));
	});

	it('opens the same drawer on a press of the gap itself', async () => {
		vi.mocked(apiFetchWithSession).mockRejectedValue(new Error('offline'));
		await setup();

		await testPage.getByRole('button', { name: /Nobody on call, Nov 14 to Dec 13/ }).first().click();

		await expect.element(testPage.getByRole('dialog')).toBeVisible();
	});

	it('offers a Doula, who cannot fill a gap, no button and no press', async () => {
		asVariant(asDoula);
		await setup();

		expect(testPage.getByRole('button', { name: /Add a Doula/ }).elements()).toHaveLength(0);
		expect(testPage.getByRole('button', { name: /Nobody on call/ }).elements()).toHaveLength(0);
	});
});

describe('a Practice of one Doula, away with no backup', () => {
	it('offers “Find a backup” on a birth with a day away, and opens a form for the Offer with the births it touches', async () => {
		pageState.data = { session: { ...practiceSession(['owner', 'doula']).session, hasMultipleDoulas: false } };
		await setup({ data: soloData });

		await testPage.getByRole('button', { name: 'Find a backup, Bea Okafor' }).click();

		const drawer = testPage.getByRole('dialog', { name: 'Find a backup' });
		await expect.element(drawer.getByLabelText('Email address')).toBeVisible();
		await expect.element(drawer.getByRole('checkbox', { name: /Bea Okafor, due Nov 20/ })).toBeChecked();
		await expect.element(drawer.getByLabelText('Fee for each birth')).toBeVisible();
		await expect.element(drawer.getByRole('button', { name: 'Send the Offer' })).toBeVisible();
	});

	it('counts the days away with no backup, and not Doulas, in the chips', async () => {
		pageState.data = { session: { ...practiceSession(['owner', 'doula']).session, hasMultipleDoulas: false } };
		await setup({ data: soloData });

		await expect.element(testPage.getByText(/days? away, no backup/).first()).toBeVisible();
		expect(testPage.getByText('uncovered tonight').elements()).toHaveLength(0);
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
		await expect.element(testPage.getByRole('heading', { name: 'Doulas' })).toBeVisible();
		expect(testPage.getByText('Free').elements()).toHaveLength(0);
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
		await expect.element(testPage.getByRole('status').first()).toHaveTextContent(/Sat Nov 14 to Sun Dec 13/);

		await applyToBeforeFrom();

		expect(testPage.getByText(/Sat Nov 14 to Sun Dec 13/).elements()).toHaveLength(0);
		expect(testPage.getByRole('list', { name: /^Births on call/ }).elements()).toHaveLength(0);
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

	it('counts the births in the table’s caption', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('list', { name: `Births on call (${roster.windows.length})` }))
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
		await expect.element(testPage.getByRole('status')).toHaveTextContent(/Sat Nov 14 to Sun Dec 13/);
	});
});

describe('recording a time you cannot be reached (#2934)', () => {
	it('offers an Owner the act for a Doula, carrying the roster’s view and the Doula it was narrowed to', async () => {
		setAddress('?days=7&doula=staff-2');

		await setup({ data: { ...data, view: { ...data.view, preset: 7, doula: 'staff-2' } } });

		await expect
			.element(testPage.getByRole('link', { name: 'Add time away' }))
			.toHaveAttribute('href', `${onCallPath}/cannot-be-reached?back=days%3D7%26doula%3Dstaff-2&doula=staff-2`);
	});

	it('offers a Doula the act for herself, and a contractor too', async () => {
		asVariant(asDoula);
		const { unmount } = await setup();
		await expect.element(testPage.getByRole('link', { name: 'Add time away' })).toBeVisible();
		unmount();

		asVariant(asContractor);
		await setup({ data: asContractor.props!.data as OnCallPageData });
		await expect.element(testPage.getByRole('link', { name: 'Add time away' })).toBeVisible();
	});

	it('offers nobody the act who is neither a Doula nor an Owner or Admin', async () => {
		pageState.data = { session: { ...practiceSession(['bookkeeper']).session } };

		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Add time away' })).not.toBeInTheDocument();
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

		await expect.element(testPage.getByRole('list', { name: /Births on call/ })).toBeVisible();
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

	it('offers the act as “Add time away” whether there is one Doula or two', async () => {
		asOnlyDoula(false);
		await setup({ data: withoutGaps() });

		await expect.element(testPage.getByRole('link', { name: 'Add time away' })).toBeVisible();
	});
});
