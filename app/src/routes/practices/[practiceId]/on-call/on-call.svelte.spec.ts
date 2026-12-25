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
import { defined } from '#testing/defined.js';
import { pageState } from '#testing/routePage.js';
import { afterNavigate, goto, invalidate } from '$app/navigation';
import { apiFetchWithSession } from '#lib/api.js';
import { asContractor, asDoula, data, emptyWithNext, fixture, inDoulas, roster } from './page.fixture.js';
import type { OnCallPageData } from './+page.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const takeOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ takeOutcome, gotoWithOutcome: vi.fn() }));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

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

const arrived = () => (vi.mocked(afterNavigate).mock.calls.at(-1)![0] as () => void)();

beforeEach(async () => {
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

const daysSelect = () => testPage.getByRole('combobox', { name: 'Days' });

async function applyToBeforeFrom() {
	await daysSelect().selectOptions('choose');
	await testPage.getByLabelText('From', { exact: true }).fill('2026-11-25');
	await testPage.getByLabelText('To', { exact: true }).fill('2026-11-20');
	await testPage.getByRole('button', { name: 'Apply' }).click();
}

const emptyData = (overrides: Partial<OnCallPageData> = {}): OnCallPageData => ({
	...data,
	roster: { ...roster, windows: [], noWindow: [], doulas: [] },
	...overrides
});

const soloDoula = defined(roster.doulas[0]);
const soloRoster = {
		...roster,
		windows: [
			{
				...defined(roster.windows[1]),
				onCall: [{ staffId: soloDoula.staffId, name: soloDoula.name, days: [{ start: '2026-11-01', end: '2026-12-04' }], narrowed: false }],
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
};
const soloData: OnCallPageData = { ...data, roster: soloRoster, tonight: soloRoster };
const asSolo = () => {
	pageState.data = { session: { ...practiceSession(['owner', 'doula']).session, hasMultipleDoulas: false } };
};

describe('Tonight', () => {
	it('puts tonight first, one card for each birth, by its Client, with the Doulas on it', async () => {
		await setup();

		await expect.element(testPage.getByRole('heading', { name: 'Tonight', level: 2 })).toBeVisible();
		await expect.element(testPage.getByText('You', { exact: true }).first()).toBeVisible();
		await expect.element(testPage.getByText('Jo Park', { exact: true }).first()).toBeVisible();
		await expect.element(testPage.getByText('Cleo Marsh', { exact: true }).first()).toBeVisible();
	});

	it('links the number of a Doula on call, and draws none for the reader', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Call Jo Park, (585) 555-0142' }).first())
			.toHaveAttribute('href', 'tel:+15855550142');
		expect(testPage.getByRole('link', { name: /^Call You/ }).elements()).toHaveLength(0);
	});

	it('draws a warning card for each birth nobody covers, and gives an Owner “Add a Doula” on it', async () => {
		vi.mocked(apiFetchWithSession).mockRejectedValue(new Error('offline'));
		await setup();

		await expect.element(testPage.getByText('Nobody on call', { exact: true }).first()).toBeVisible();
		await testPage.getByRole('button', { name: 'Add a Doula, Anne-Marie Ochieng-Whitfield' }).first().click();

		await expect.element(testPage.getByRole('dialog', { name: 'Anne-Marie Ochieng-Whitfield' })).toBeVisible();
	});

	it('draws no “Add a Doula” for a Doula, who cannot fill a gap', async () => {
		asVariant(asDoula);
		await setup();

		await expect.element(testPage.getByText('Nobody on call', { exact: true }).first()).toBeVisible();
		expect(testPage.getByRole('button', { name: /Add a Doula/ }).elements()).toHaveLength(0);
	});

	it('folds the covered births after the sixth, and never a gap', async () => {
		const birth = defined(roster.windows[1]);
		const gap = defined(roster.windows[0]);
		const jo = [
			{ staffId: 'staff-8', name: 'Jo Park' },
			{ staffId: 'staff-9', name: 'Jo Park' }
		];
		const windows = [
			...Array.from({ length: 8 }, (_, index) => ({
				...birth,
				engagementId: `covered-${index}`,
				clientName: `Client ${index}`,
				tonight: { holders: jo, isNobody: false }
			})),
			...Array.from({ length: 7 }, (_, index) => ({
				...gap,
				engagementId: `gap-${index}`,
				clientName: `Gap ${index}`,
				tonight: { holders: [], isNobody: true }
			}))
		];
		await setup({ data: { ...data, tonight: { ...roster, windows } } });

		await expect.element(testPage.getByText('Gap 6', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText('Client 5', { exact: true })).toBeVisible();
		expect(testPage.getByText('Client 6', { exact: true }).elements()).toHaveLength(0);

		await testPage.getByRole('button', { name: 'Show 2 more' }).click();

		await expect.element(testPage.getByText('Client 7', { exact: true })).toBeVisible();
		await expect.poll(() => document.activeElement?.textContent).toContain('Client 6');
		expect(testPage.getByRole('button', { name: /^Show \d+ more$/ }).elements()).toHaveLength(0);
	});

	it('names no Doula in a one-Doula Practice, and says Away with Find a backup', async () => {
		asSolo();
		const away = { ...defined(soloRoster.windows[0]), tonight: { holders: [], isNobody: true } };
		const held = { ...defined(soloRoster.windows[0]), engagementId: 'eng-9', clientName: 'Quinn Estrada' };
		await setup({ data: { ...soloData, tonight: { ...soloRoster, windows: [away, held] } } });

		const tonight = testPage.getByRole('heading', { name: 'Tonight', level: 2 });
		await expect.element(tonight).toBeVisible();
		const section = tonight.element().closest('section')!;
		expect(section.textContent).toContain('Away');
		expect(section.textContent).not.toContain('On call');
		expect(section.textContent).not.toContain(soloDoula.name);
		await expect.element(testPage.getByRole('button', { name: `Find a backup, ${away.clientName}` }).first()).toBeVisible();
	});

	it('draws no section when no birth is on call tonight', async () => {
		await setup({ data: { ...data, tonight: { ...roster, windows: [] } } });

		expect(testPage.getByRole('heading', { name: 'Tonight' }).elements()).toHaveLength(0);
	});

	it('draws none until the read lands', async () => {
		await setup({});

		expect(testPage.getByRole('heading', { name: 'Tonight' }).elements()).toHaveLength(0);
	});

	it('stays when the days step away from today, from its own read', async () => {
		setAddress('?from=2026-12-01&to=2026-12-30');
		await setup({ data: { ...data, view: { ...data.view, chosen: { from: '2026-12-01', to: '2026-12-30' } }, roster: { ...roster, windows: [] } } });

		await expect.element(testPage.getByRole('heading', { name: 'Tonight', level: 2 })).toBeVisible();
	});
});

describe('the timeline of births', () => {
	it('shows the days, beside an earlier and a later arrow, with nothing opened', async () => {
		await setup();

		await expect.element(testPage.getByRole('status')).toHaveTextContent(/Nov 14 to Dec 13/);
		await expect.element(testPage.getByRole('link', { name: /^Later, Mon Dec 14 to Tue Jan 12, 2027$/ })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Earlier' })).toHaveAttribute('aria-disabled', 'true');
		expect(testPage.getByText(/More filters/).elements()).toHaveLength(0);
		expect(testPage.getByLabelText('Order').elements()).toHaveLength(0);
	});

	it('keeps last night’s days at 2am, while a birth due on the new date reads Due today', async () => {
		const dueToday = { ...defined(roster.windows[0]), dueDate: '2026-11-15' };
		await setup({ data: { ...data, now: new Date('2026-11-15T07:00:00Z'), roster: { ...roster, windows: [dueToday] } } });

		await expect.element(testPage.getByRole('status')).toHaveTextContent(/Nov 14 to Dec 13/);
		await expect.element(testPage.getByRole('group', { name: /Due today/ })).toBeVisible();
	});

	it('stands each date over the day it names at 320px, though another birth has the short gap', async () => {
		await testPage.viewport(320, 900);
		asSolo();
		const birth = defined(soloRoster.windows[0]);
		const away = defined(birth.gaps[0]);
		const other = { ...birth, engagementId: 'eng-9', clientName: 'Quinn Estrada', gaps: [{ ...away, id: 'away-9', startsAt: '2026-11-20T14:00:00Z', endsAt: '2026-11-21T13:00:00Z' }] };
		const held = { ...birth, gaps: [{ ...away, startsAt: '2026-11-21T14:00:00Z', endsAt: '2026-12-04T13:00:00Z' }] };
		await setup({ data: { ...soloData, roster: { ...soloRoster, windows: [held, other] } } });

		const date = testPage.getByText('Nov 21', { exact: true });
		await expect.element(date).toBeVisible();
		const gap = testPage.getByRole('button', { name: /^Find a backup, .*, Nov 21 to Dec 3$/ });
		await expect.poll(() => Math.abs(date.element().getBoundingClientRect().left - gap.element().getBoundingClientRect().left)).toBeLessThan(1);
		await expect.poll(() => testPage.getByRole('button', { name: 'Find a backup, Quinn Estrada, Nov 20' }).element().getBoundingClientRect().width).toBeGreaterThan(40);
	});

	it('draws each birth as one bar on the same days, named for the Client and the due date', async () => {
		await setup();

		const births = testPage.getByRole('list', { name: 'Births on call (6)' });
		await expect.element(births).toBeVisible();
		await expect.element(births.getByRole('group', { name: 'Bea Okafor, Due Nov 20' })).toBeVisible();
		await expect.element(births.getByRole('group', { name: 'Casey Estrada, Due Dec 12' })).toBeVisible();
	});

	it('opens each birth at its On call section, with the weeks along and the due date under the name', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'Bea Okafor' }).first())
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/eng-2#on-call`);
		await expect.element(testPage.getByText(/weeks, due Nov 20/)).toBeVisible();
	});

	it('has one link under each name, to the birth, where Handoff is', async () => {
		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Bea Okafor' }).first()).toBeVisible();
		expect(testPage.getByRole('link', { name: /Handoff/ }).elements()).toHaveLength(0);
	});

	it('opens “Change days” from a stretch of the bar, for an Owner', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: /^Change days, / }).first())
			.toHaveAttribute('href', expect.stringMatching(/\/engagements\/[^/]+\/on-call-days$/));
	});

	it('draws a plain bar for a Doula', async () => {
		asVariant(asDoula);
		await setup();

		await expect.element(testPage.getByRole('list', { name: /^Births on call/ })).toBeVisible();
		expect(testPage.getByRole('link', { name: /^Change days/ }).elements()).toHaveLength(0);
	});

	it('says in words who is on call for each stretch, and where nobody is, to a reader who cannot fill it', async () => {
		asVariant(asDoula);
		await setup();

		await expect.element(testPage.getByText('Jo Park on call, covering').first()).toBeInTheDocument();
		await expect.element(testPage.getByText(/Nobody on call/).first()).toBeInTheDocument();
	});

	it('says a birth’s own start under its name', async () => {
		await setup();

		await expect.element(testPage.getByText(/from week 38|from the start/).first()).toBeVisible();
	});

	it('draws a key for the due date pin, and no rule sentence, no chips and no separate section for births with no due date', async () => {
		await setup();

		await expect.element(testPage.getByText('Due date', { exact: true })).toBeVisible();
		expect(testPage.getByText(/On call from week 37/).elements()).toHaveLength(0);
		expect(testPage.getByText('uncovered tonight').elements()).toHaveLength(0);
		expect(testPage.getByRole('heading', { name: 'No due date yet' }).elements()).toHaveLength(0);
	});

	it('lists the births with no due date in the same list, each with “Add due date” and the Doula on it', async () => {
		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Wilhelmina Featherstonehaugh-Pemberton', exact: true })).toBeVisible();
		await expect.element(testPage.getByText('No Doula')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Add due date, Dot Nakamura' }))
			.toHaveAttribute('href', `/practices/${practiceId}/engagements/eng-no-due`);
	});

	it.each([
		{ who: 'an employed Doula', variant: asDoula, links: 1 },
		{ who: 'a contractor, whom the BFF refuses', variant: asContractor, links: 0 }
	])('draws $links “Add due date” on a birth for $who', async ({ variant, links }) => {
		asVariant(variant);
		await setup();

		const rows = testPage.getByLabelText('Births with no due date');
		await expect.element(rows.getByRole('link', { name: 'Dot Nakamura', exact: true })).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Add due date, Dot Nakamura' }).elements()).toHaveLength(links);
	});

	it('draws no list of births under the Doulas', async () => {
		setAddress('?show=doulas');
		await setup({ data: inDoulas.component!.props!.data as OnCallPageData });

		expect(testPage.getByRole('list', { name: /^Births on call/ }).elements()).toHaveLength(0);
		expect(testPage.getByRole('link', { name: 'Add due date, Dot Nakamura' }).elements()).toHaveLength(0);
	});
});

describe('filling a gap', () => {
	it('names the gap bar for what it does, and opens the drawer of available Doulas on the birth', async () => {
		vi.mocked(apiFetchWithSession).mockRejectedValue(new Error('offline'));
		await setup();

		await testPage.getByRole('button', { name: /^Add a Doula, Anne-Marie Ochieng-Whitfield/ }).last().click();

		await expect.element(testPage.getByRole('dialog')).toBeVisible();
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
		await testPage.getByRole('button', { name: 'Add, Bethany Kroll' }).click();

		await vi.waitFor(() => expect(invalidate).toHaveBeenCalledWith(ON_CALL_READ));
		const said = testPage.getByRole('status').filter({ hasText: 'Bethany Kroll is on call.' });
		await expect.element(said).toHaveFocus();
	});

	it('offers a Doula, who cannot fill a gap, no button and no press', async () => {
		asVariant(asDoula);
		await setup();

		expect(testPage.getByRole('button', { name: /Add a Doula/ }).elements()).toHaveLength(0);
		expect(testPage.getByRole('button', { name: /Nobody on call/ }).elements()).toHaveLength(0);
	});
});

describe('a Practice of one Doula, away with no backup', () => {
	it('draws the heading “Births” and no switch', async () => {
		asSolo();
		await setup({ data: soloData });

		await expect.element(testPage.getByRole('heading', { name: 'Births', level: 2 })).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Doulas', exact: true }).elements()).toHaveLength(0);
	});

	it('offers “Find a backup” on a birth with a day away, and opens a form for the Offer with the births it touches', async () => {
		asSolo();
		await setup({ data: soloData });

		await testPage.getByRole('button', { name: /^Find a backup, Bea Okafor/ }).click();

		const drawer = testPage.getByRole('dialog', { name: 'Find a backup' });
		await expect.element(drawer.getByLabelText('Email address')).toBeVisible();
		await expect.element(drawer.getByRole('checkbox', { name: /Bea Okafor, due Nov 20/ })).toBeChecked();
		await expect.element(drawer.getByLabelText('Fee for each birth')).toBeVisible();
		await expect.element(drawer.getByRole('button', { name: 'Send Offer' })).toBeVisible();
	});

	it('draws no chips and no flag that cannot fire', async () => {
		asSolo();
		await setup({ data: soloData });

		expect(testPage.getByText(/days? away, no backup/).elements()).toHaveLength(0);
		expect(testPage.getByText('uncovered tonight').elements()).toHaveLength(0);
	});
});

describe('the switch between births and Doulas', () => {
	it('is two links, with Births current, and keeps the other choices in the address', async () => {
		setAddress('?days=7&doula=staff-2');
		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Births', exact: true })).toHaveAttribute('aria-current', 'page');
		await expect
			.element(testPage.getByRole('link', { name: 'Doulas', exact: true }))
			.toHaveAttribute('href', `${onCallPath}?days=7&doula=staff-2&show=doulas`);
	});

	it('moves to the Doulas without losing focus', async () => {
		await setup();
		await testPage.getByRole('link', { name: 'Doulas', exact: true }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${onCallPath}?show=doulas`, { replaceState: false, reset: false }));
		await expect.element(testPage.getByRole('link', { name: 'Doulas', exact: true })).toHaveFocus();
	});

	it('leaves a press with a modifier key to the browser', async () => {
		await setup();
		const link = testPage.getByRole('link', { name: 'Doulas', exact: true });
		link.element().addEventListener('click', (event) => event.preventDefault());

		await link.click({ modifiers: ['Control'] });

		expect(goto).not.toHaveBeenCalled();
	});

	it('is not offered to a contractor, whose link to the Doulas opens on the births', async () => {
		asVariant(asContractor);
		setAddress('?show=doulas');
		await setup({ data: asContractor.component!.props!.data as OnCallPageData });

		await expect.element(testPage.getByRole('heading', { name: 'Births', level: 2 })).toBeVisible();
		await expect.element(testPage.getByRole('list', { name: /^Births on call/ })).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Doulas', exact: true }).elements()).toHaveLength(0);
	});

	it('opens on the Doulas when the address says so, and drops Needing cover from it', async () => {
		setAddress('?show=doulas&cover=needed');
		await setup({ data: inDoulas.component!.props!.data as OnCallPageData });

		await expect.element(testPage.getByRole('link', { name: 'Doulas', exact: true })).toHaveAttribute('aria-current', 'page');
		expect(testPage.getByRole('checkbox', { name: 'Needing cover' }).elements()).toHaveLength(0);
	});

	it('draws a row for each Doula with her births and time away, and the Doulas who are free as a short list of names', async () => {
		setAddress('?show=doulas');
		await setup({ data: inDoulas.component!.props!.data as OnCallPageData });

		const rows = testPage.getByRole('list', { name: 'Doulas', exact: true });
		await expect.element(rows).toBeVisible();
		await expect.element(rows.getByText(/^Anne-Marie Ochieng-Whitfield, /).first()).toBeInTheDocument();
		await expect.element(rows.getByText(/^Away, Nov 14/).first()).toBeInTheDocument();
		await expect.element(testPage.getByRole('list', { name: 'Free Doulas' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { name: 'Free' })).toBeVisible();
	});

	it('says whose a stretch is, on focus, where it is too narrow for its words', async () => {
		setAddress('?show=doulas');
		await setup({ data: inDoulas.component!.props!.data as OnCallPageData });

		// A bare list item with the same words twice (read aloud, and drawn on focus) is the one thing an accessible query cannot tell apart (case 1 of the rule).
		const items = [...document.querySelectorAll<HTMLElement>('li.item[tabindex]')];
		expect(items.length).toBeGreaterThan(0);
		const item = defined(items[0]);
		item.focus();
		const tip = item.querySelector<HTMLElement>('.tip')!;
		await vi.waitFor(() => expect(getComputedStyle(tip).display).toBe('block'));
		expect(tip.textContent).toBe(item.querySelector('.visually-hidden')!.textContent);
	});

	it('writes under the lane whose each stretch with no name on it is', async () => {
		setAddress('?show=doulas');
		await setup({ data: inDoulas.component!.props!.data as OnCallPageData });

		// Hidden from a screen reader, which has the same words on each stretch (case 2 of the rule).
		await expect.poll(() => {
			const blank = [...document.querySelectorAll('li.item')].filter((item) => item.querySelector('.label')!.textContent === '');
			return blank.length > 0 && blank.every((item) => {
				const [name] = item.querySelector('.visually-hidden')!.textContent.split(', ', 1);
				return item.closest('.track')!.querySelector('.unnamed')?.textContent.includes(name!);
			});
		}).toBe(true);
	});

	it('draws every name it chose in full, at 1440px and after the window narrows', async () => {
		setAddress('?show=doulas');
		await setup({ data: inDoulas.component!.props!.data as OnCallPageData });

		for (const width of [1440, 900, 320]) {
			await testPage.viewport(width, 900);
			await expect.poll(() => [...document.querySelectorAll('li.item .label')].every((label) => {
				if (label.textContent === '') return true;
				return label.scrollHeight <= label.clientHeight + 1;
			})).toBe(true);
		}
	});

	it('draws only the Doula asked for under the Doula filter, and no list of the free', async () => {
		setAddress('?show=doulas&doula=staff-2');
		const shown = inDoulas.component!.props!.data as OnCallPageData;
		await setup({ data: { ...shown, view: { ...shown.view, doula: 'staff-2' } } });

		const rows = testPage.getByRole('list', { name: 'Doulas' });
		await expect.element(rows).toBeVisible();
		await expect.element(rows).toHaveTextContent(/Bo Ng/);
		await expect.element(rows).not.toHaveTextContent(/Marguerite/);
		expect(testPage.getByRole('list', { name: 'Free Doulas' }).elements()).toHaveLength(0);
	});
});

describe('the controls', () => {
	it('chooses the days with a pill select, in the Schedule’s order, and applies This week as days=week', async () => {
		await setup();

		await expect.element(daysSelect()).toHaveValue('30');
		const labels = daysSelect().element().querySelectorAll('option');
		expect([...labels].slice(0, 3).map((option) => option.textContent)).toEqual(['Tonight', 'Next 7 days', 'This week']);
		await daysSelect().selectOptions('week');

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${onCallPath}?days=week`, { replaceState: false, reset: false }));
	});

	it('steps later without a full reload, keeping every other filter', async () => {
		setAddress('?cover=needed&days=7');
		await setup({ data: { ...data, view: { ...data.view, preset: 7, needsCover: true } } });

		await testPage.getByRole('link', { name: /^Later, / }).click();

		expect(goto).toHaveBeenCalledWith(`${onCallPath}?from=2026-11-21&to=2026-11-27&cover=needed`, { replaceState: false, reset: false });
	});

	it('does nothing when Earlier is pressed at today, and keeps it in the tab order', async () => {
		await setup();

		await testPage.getByRole('link', { name: 'Earlier' }).click({ force: true });

		expect(goto).not.toHaveBeenCalled();
		await expect.element(testPage.getByRole('link', { name: 'Earlier' })).toHaveAttribute('href');
	});

	it('draws “Today” only after the days have stepped away from it, and goes back to the same days from today', async () => {
		await setup();
		expect(testPage.getByRole('link', { name: 'Today' }).elements()).toHaveLength(0);
		const { unmount } = await setup();
		await unmount();

		setAddress('?from=2026-11-21&to=2026-12-20');
		await setup({ data: { ...data, view: { ...data.view, chosen: { from: '2026-11-21', to: '2026-12-20' } } } });
		await testPage.getByRole('link', { name: 'Today' }).click();

		expect(goto).toHaveBeenCalledWith(onCallPath, { replaceState: false, reset: false });
	});

	it('applies Tonight when it is chosen', async () => {
		await setup();

		await daysSelect().selectOptions('tonight');

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${onCallPath}?days=tonight`, { replaceState: false, reset: false }));
	});

	it('offers an Owner “Needing cover” as a box and the Doula filter, and applies each as it is chosen', async () => {
		await setup();

		await testPage.getByRole('checkbox', { name: 'Needing cover' }).click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${onCallPath}?cover=needed`, { replaceState: false, reset: false }));
		await testPage.getByRole('combobox', { name: 'Doula' }).selectOptions('staff-2');
		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`${onCallPath}?doula=staff-2`, { replaceState: false, reset: false }));
	});

	it('words the reader as “You” in the Doula filter, and keeps a link that said “mine”', async () => {
		pageState.data = { session: { ...practiceSession(['owner', 'doula']).session, hasOtherDoulas: true } };
		setAddress('?mine=true');
		await setup({ data: { ...data, view: { ...data.view, isMine: true } } });

		const filter = testPage.getByRole('combobox', { name: 'Doula' });
		await expect.element(filter).toHaveValue('staff-1');
		await expect.element(filter).toHaveTextContent('You');
		expect(testPage.getByRole('checkbox', { name: 'Mine' }).elements()).toHaveLength(0);
	});

	it('offers an employed Doula a Doula filter of Any Doula and You, and neither Needing cover nor the rule’s link', async () => {
		asVariant(asDoula);
		await setup();

		const options = testPage.getByRole('combobox', { name: 'Doula' }).element().querySelectorAll('option');
		expect([...options].map((option) => option.textContent)).toEqual(['Any Doula', 'You']);
		expect(testPage.getByRole('checkbox', { name: 'Needing cover' }).elements()).toHaveLength(0);
		expect(testPage.getByRole('link', { name: 'On-call rule' }).elements()).toHaveLength(0);
	});

	it('offers a contractor neither a filter nor a box, over her own births', async () => {
		asVariant(asContractor);
		await setup({ data: asContractor.component!.props!.data as OnCallPageData });

		expect(testPage.getByRole('checkbox').elements()).toHaveLength(0);
		expect(testPage.getByRole('combobox', { name: 'Doula' }).elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('list', { name: /^Births on call/ })).toBeVisible();
	});

	it('shows each filter as it is on', async () => {
		setAddress('?days=tonight&cover=needed&doula=staff-2');
		await setup({ data: { ...data, view: { preset: 1, isMine: false, doula: 'staff-2', needsCover: true, by: 'births' } } });

		await expect.element(daysSelect()).toHaveValue('tonight');
		await expect.element(testPage.getByRole('checkbox', { name: 'Needing cover' })).toBeChecked();
		await expect.element(testPage.getByRole('combobox', { name: 'Doula' })).toHaveValue('staff-2');
	});

	it('words a chosen range by its days in the Days select, and opens From and To', async () => {
		setAddress('?from=2026-11-21&to=2026-12-05');
		await setup({ data: { ...data, view: { preset: 30, chosen: { from: '2026-11-21', to: '2026-12-05' }, isMine: false, doula: '', needsCover: false, by: 'births' } } });

		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveValue('2026-11-21');
		await expect.element(daysSelect()).toHaveValue('choose');
	});

	it('opens From and To on the days the choice before showed, and says the longest range before it is hit', async () => {
		await setup();

		await daysSelect().selectOptions('choose');

		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveValue('2026-11-14');
		await expect.element(testPage.getByLabelText('To', { exact: true })).toHaveValue('2026-12-13');
		await expect.element(testPage.getByText('Both days are included. Up to 92 days, starting today or later.')).toBeVisible();
		await expect.element(testPage.getByLabelText('From', { exact: true })).toHaveAttribute('min', '2026-11-14');
		await expect.element(testPage.getByLabelText('To', { exact: true })).toHaveAttribute('max', '2027-02-13');
		expect(goto).not.toHaveBeenCalled();
	});

	it('navigates to the days a reader typed, keeping them in the address', async () => {
		await setup();

		await daysSelect().selectOptions('choose');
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

	it('draws neither the days’ births nor the list while the days typed are refused', async () => {
		await setup();

		await applyToBeforeFrom();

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

		await expect.element(daysSelect()).toHaveValue('choose');
		await expect.element(daysSelect()).toHaveTextContent('Nov 21 to Nov 27');
		expect(testPage.getByLabelText('From', { exact: true }).elements()).toHaveLength(0);
	});

	it('words a range over 92 days in place, and a From before today', async () => {
		await setup();

		await daysSelect().selectOptions('choose');
		await testPage.getByLabelText('To', { exact: true }).fill('2027-06-01');
		await testPage.getByRole('button', { name: 'Apply' }).click();
		await expect.element(testPage.getByRole('alert')).toHaveTextContent(TOO_MANY_DAYS);

		await testPage.getByLabelText('From', { exact: true }).fill('2026-11-01');
		await testPage.getByRole('button', { name: 'Apply' }).click();
		await expect.element(testPage.getByRole('alert')).toHaveTextContent(FROM_BEFORE_TODAY);
		expect(goto).not.toHaveBeenCalled();
	});

	it('says the BFF’s refusal of the days in the same place, with the fields kept and no births read', async () => {
		setAddress('?from=2026-11-14&to=2027-06-01');
		await setup({
			data: {
				view: { preset: 30, chosen: { from: '2026-11-14', to: '2027-06-01' }, isMine: false, doula: '', needsCover: false, by: 'births' },
				now: data.now,
				rangeErrors: { to: TOO_MANY_DAYS }
			}
		});

		await expect.element(testPage.getByRole('alert')).toHaveTextContent(TOO_MANY_DAYS);
		await expect.element(testPage.getByLabelText('To', { exact: true })).toHaveValue('2027-06-01');
		expect(testPage.getByRole('list', { name: /^Births on call/ }).elements()).toHaveLength(0);
	});

	it('puts the controls back in step with the address after a move', async () => {
		setAddress('?days=7&cover=needed');
		await setup();

		arrived();

		await expect.element(daysSelect()).toHaveValue('7');
		await expect.element(testPage.getByRole('checkbox', { name: 'Needing cover' })).toBeChecked();
	});

	it('hands focus to the days shown when the control that had it is gone after a step', async () => {
		setAddress('?from=2026-11-21&to=2026-12-20');
		await setup({ data: { ...data, view: { ...data.view, chosen: { from: '2026-11-21', to: '2026-12-20' } } } });

		await testPage.getByRole('link', { name: 'Today' }).click();
		(document.activeElement as HTMLElement | null)?.blur();
		await testPage.getByRole('link', { name: /^Later, / }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledTimes(2));
	});
});

describe('when there is nothing to show', () => {
	it('says one thing, and goes to the next birth by name and day', async () => {
		setAddress('?days=7');
		await setup({ data: emptyWithNext.component!.props!.data as OnCallPageData });

		await expect.element(testPage.getByText('No births on call')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Testa Moreau-Featherstonehaugh, from Mar 25' }))
			.toHaveAttribute('href', `${onCallPath}?from=2027-03-25&to=2027-03-31`);
	});

	it('says Needing cover found none, and offers every birth', async () => {
		setAddress('?cover=needed');
		await setup({ data: emptyData({ view: { ...data.view, needsCover: true } }) });

		await expect.element(testPage.getByText('Every birth is covered')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Show all births' })).toBeVisible();
	});

	it('names the Doula asked for, and You for the reader', async () => {
		setAddress('?doula=staff-2');
		await setup({ data: emptyData({ view: { ...data.view, doula: 'staff-2' } }) });
		await expect.element(testPage.getByText(/^No births for /)).toBeVisible();
	});

	it('draws no way on when the BFF names no next birth', async () => {
		await setup({ data: emptyData() });

		await expect.element(testPage.getByText('No births on call')).toBeVisible();
		expect(testPage.getByRole('link', { name: /, from / }).elements()).toHaveLength(0);
	});

	it.each([
		['whoever can add one', false, 'Add a Client'],
		['a contractor', true, 'Open Offers']
	])('offers a next act on a Practice with no births, to %s', async (_who, isContractor, label) => {
		if (isContractor) asVariant(asContractor);
		const none = { ...roster, windows: [], noWindow: [], doulas: [] };
		await setup({ data: emptyData({ roster: none, view: { ...data.view, doula: '', isMine: false } }) });

		await expect.element(testPage.getByRole('link', { name: label })).toBeVisible();
	});

	it('still lists the births with no due date', async () => {
		await setup({ data: emptyData({ roster: { ...roster, windows: [], doulas: [] } }) });

		await expect.element(testPage.getByText('No births on call')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Add due date, Dot Nakamura' })).toBeVisible();
	});
});

describe('while the roster is read', () => {
	it('draws the controls and a skeleton, and says what it is loading', async () => {
		await setup({});

		await expect.element(daysSelect()).toHaveValue('30');
		await expect.element(testPage.getByRole('status', { name: 'Loading who is on call' })).toBeVisible();
		expect(testPage.getByRole('list', { name: /^Births on call/ }).elements()).toHaveLength(0);
	});

	it('says what happened when the read failed, keeps the controls, and tries again', async () => {
		setAddress('?days=7');
		const onRetry = vi.fn(async () => {});
		await setup({ hasReadFailed: true, onRetry });

		await expect.element(testPage.getByText("Who is on call didn't load.")).toBeVisible();
		await expect.element(daysSelect()).toHaveValue('7');
		await testPage.getByRole('button', { name: 'Try again' }).click();

		expect(onRetry).toHaveBeenCalledOnce();
	});
});

describe('the heading row', () => {
	it('offers an Owner the rule, as a secondary link to the Settings page that holds it', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('link', { name: 'On-call rule' }))
			.toHaveAttribute('href', `/practices/${practiceId}/settings/on-call`);
	});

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
		await unmount();

		asVariant(asContractor);
		await setup({ data: asContractor.component!.props!.data as OnCallPageData });
		await expect.element(testPage.getByRole('link', { name: 'Add time away' })).toBeVisible();
	});

	it('offers nobody the act who is neither a Doula nor an Owner or Admin', async () => {
		pageState.data = { session: { ...practiceSession(['bookkeeper']).session } };

		await setup();

		await expect.element(testPage.getByRole('link', { name: 'Add time away' })).not.toBeInTheDocument();
	});

	it('says what the act did above the title', async () => {
		takeOutcome.mockReturnValueOnce('Your time away is added to 2 births.');

		await setup();

		await expect.element(testPage.getByRole('status').first()).toHaveTextContent('Your time away is added to 2 births.');
	});
});

describe('how a Doula reads it', () => {
	it('opens an employed Doula’s link on You', async () => {
		asVariant({ pageData: practiceSession(['doula']) });
		pageState.data = { session: { ...practiceSession(['doula']).session, hasOtherDoulas: true } };
		setAddress('?mine=true');

		await setup({ data: { ...data, view: { ...data.view, isMine: true }, filters: { from: '2026-11-14', to: '2026-12-13', staffId: 'staff-1' } } });

		await expect.element(testPage.getByRole('combobox', { name: 'Doula' })).toHaveValue('staff-1');
		await expect.element(testPage.getByRole('status').first()).toHaveTextContent(/Nov 14 to Dec 13/);
	});
});

const asOnlyDoula = (hasMultipleDoulas: boolean) => {
	pageState.data = { session: { ...practiceSession(['owner', 'doula']).session, hasMultipleDoulas } };
};
const withoutGaps = (): OnCallPageData => ({
	...data,
	roster: { ...roster, windows: roster.windows.map((window) => ({ ...window, gaps: [] })) }
});
const doulaFilter = () => testPage.getByRole('combobox', { name: 'Doula' }).elements();
const needingCover = () => testPage.getByRole('checkbox', { name: 'Needing cover' }).elements();

describe('a Practice of one Doula (#3125)', () => {
	it('draws no Doula filter and no Needing cover when no birth has a gap', async () => {
		asOnlyDoula(false);
		await setup({ data: withoutGaps() });

		await expect.element(testPage.getByRole('list', { name: /Births on call/ })).toBeVisible();
		expect(doulaFilter()).toHaveLength(0);
		expect(needingCover()).toHaveLength(0);
		await expect.element(daysSelect()).toBeVisible();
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
		await expect.element(testPage.getByRole('combobox', { name: 'Doula' })).toBeVisible();
	});

	it('draws both at a Practice of two Doulas, gaps or none', async () => {
		asOnlyDoula(true);
		await setup({ data: withoutGaps() });

		await expect.element(testPage.getByRole('checkbox', { name: 'Needing cover' })).toBeVisible();
		await expect.element(testPage.getByRole('combobox', { name: 'Doula' })).toBeVisible();
	});

	it('offers the act as “Add time away” whether there is one Doula or two', async () => {
		asOnlyDoula(false);
		await setup({ data: withoutGaps() });

		await expect.element(testPage.getByRole('link', { name: 'Add time away' })).toBeVisible();
	});
});
