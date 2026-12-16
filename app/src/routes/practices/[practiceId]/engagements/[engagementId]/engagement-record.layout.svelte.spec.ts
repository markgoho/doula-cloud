import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { jsonResponse } from '#lib/testResponse.js';
import { rememberRecordNames } from '#lib/recordNames.svelte.js';
import type { Offer } from '#lib/offer.js';
import '#lib/styles/app.css';
import Route from './+page.svelte';
import Screen from './EngagementScreen.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { detail as baseDetail, fixture, session, typical } from './page.fixture.js';
import { goto } from '$app/navigation';
import { pageState } from '#testing/routePage.js';
import { followTheRecordAddress } from '#testing/recordAddress.svelte.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), afterNavigate: vi.fn() }));
followTheRecordAddress(goto);

const apiFetchWithSession = vi.hoisted(() => vi.fn());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession, apiFetch: vi.fn(), didFollowSessionRefusal: vi.fn() }));
vi.mock('#lib/pushRefresh.js', () => ({ subscribeToThreadPushMessages: vi.fn(() => vi.fn()) }));

/*
 * The Engagement record at the widths a Practice's people hold it at, in the
 * states that give a pane the most to hold (ADR-0024, ADR-0025): the fixture's
 * own hostile names, and the states the record is read in when it has nothing
 * to show yet. Each pane is opened, and the page must never scroll sideways.
 */
const WIDTHS = [320, 375, 768, 1280];
const PANES = ['On call', 'Birth outcome', 'Contract', 'Payer', 'Visits', 'Care Plan', 'Birth Plan', 'Invoices', 'Superbills', 'Claims', 'Offers', 'Doula fees', 'Messages', 'Activity', 'Details'];

type Respond = (path: string) => Response | undefined;

const longOffers: Offer[] = Array.from({ length: 6 }, (_, index) => ({
	offerId: `offer-${index}`,
	state: (['offered', 'accepted', 'declined', 'withdrawn', 'superseded', 'expired'] as const)[index]!,
	clientFirstInitial: 'M',
	clientArea: 'Brighton',
	dueDate: '2027-03-01',
	employmentType: 'contractor',
	offeredAt: '2026-10-01T15:00:00Z',
	expiresAt: '2026-10-08T15:00:00Z',
	targetName: `Persephone-Anne Vandermeulen-Achterberg the ${['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'][index]}, CD(DONA)`,
	targetAddress: `persephone.vandermeulen.achterberg.${index}@a-very-long-practice-domain-name.example.org`
}));

const states: { name: string; detail: Record<string, unknown>; respond: Respond }[] = [
	{
		name: 'a Client with no Invoices and money left to bill',
		detail: {},
		respond: (path) =>
			path.endsWith('/contract/invoices')
				? jsonResponse({
						items: [],
						hasMore: false,
						contractBilling: { priceCents: 450_000, billedCents: 0, unbilledCents: 450_000 },
						owed: { owedCents: 0, overdueCents: 0 }
					})
				: undefined
	},
	{
		name: 'six Offers with long names',
		detail: { hasOffers: true },
		respond: (path) => (path.endsWith('/offers') ? jsonResponse({ items: longOffers }) : undefined)
	},
	{
		name: 'a long Client name',
		detail: {
			clientName: 'Maria-Guadalupe',
			clientDisplayName: 'Maria-Guadalupe Hernández-Vandermeulen de la Rosa-Achterberg'
		},
		respond: () => {}
	},
	{
		name: 'a Doula with a long name and a time she cannot be reached',
		detail: {
			doulas: [{ staffId: 'staff-1', name: 'Persephone Vandermeulen-Achterberg-Montgomery, CD(DONA), LCCE', openVisits: 0 }]
		},
		respond: () => {}
	},
	{
		name: 'an empty record',
		detail: {
			status: 'intake',
			statusMoves: [],
			dueDate: undefined,
			birthOutcome: undefined,
			pregnancyEndedOn: undefined,
			startNote: undefined,
			doulas: [],
			hasVisits: false,
			hasMessages: false,
			hasInvoices: false,
			hasOffers: false,
			hasContract: false,
			hasCarePlan: false,
			hasBirthPlan: false,
			hasDoulaFees: false
		},
		respond: (path) => {
			if (/\/(visits|messages|offers|doula-fees)/.test(path)) return jsonResponse({ items: [], hasMore: false });
			if (path.endsWith('/contract/invoices')) return jsonResponse({ items: [], hasMore: false });
			if (/\/(contract|plans\/[a-z_]+)$/.test(path)) return jsonResponse({ message: 'Not found.' }, 404);
			return;
		}
	}
];

const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const hasSidewaysScroll = () => document.documentElement.scrollWidth > document.documentElement.clientWidth;

function answer(respond: Respond) {
	apiFetchWithSession.mockImplementation((path: string) =>
		Promise.resolve(respond(path) ?? typical.respond!(path) ?? jsonResponse({ message: 'Not available.' }, 403))
	);
}

const idOf = (pane: string) => pane.toLowerCase().replaceAll(' ', '-');

async function openPane(pane: string) {
	location.hash = idOf(pane);
	await expect.element(testPage.getByRole('heading', { level: 2, name: pane, exact: true })).toBeVisible();
	await vi.waitFor(() => expect(testPage.getByRole('status').filter({ hasText: /^Loading/ }).elements()).toHaveLength(0));
}

describe.each(WIDTHS)('the Engagement record at %ipx', (width) => {
	it.each(states)('never scrolls sideways on any pane with $name', async ({ detail, respond }) => {
		await testPage.viewport(width, 900);
		answer(respond);
		const data = { ...baseDetail, ...detail, session };
		await render(Screen, { data });
		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();

		const sideways: string[] = [];
		const drawn = PANES.filter((name) => document.querySelector(`#${idOf(name)}`));
		for (const pane of drawn) {
			await openPane(pane);
			if (hasSidewaysScroll()) sideways.push(pane);
		}

		expect(drawn.length).toBeGreaterThan(3);
		expect(sideways).toEqual([]);
	});
});

describe.each(WIDTHS)('the Details pane at %ipx', (width) => {
	it('keeps a long email address inside the Client card', async () => {
		await testPage.viewport(width, 900);
		const email = 'persephone.vandermeulen+achterberg-montgomery@a-very-long-practice-domain-name.example.org';
		apiFetchWithSession.mockImplementation(async (path: string) => {
			const response = typical.respond!(path) ?? jsonResponse({ message: 'Not available.' }, 403);
			if (!/\/clients\/[^/]+$/.test(path)) return response;
			return jsonResponse({ ...((await response.json()) as object), email });
		});
		await render(Screen, { data: { ...baseDetail, session } });
		await openPane('Details');
		const link = testPage.getByRole('link', { name: email });
		await expect.element(link).toBeVisible();

		// No accessible query finds the card: it is a plain box around the Client's name and links.
		const card = link.element().closest('.who-card')!;
		expect(link.element().getBoundingClientRect().right).toBeLessThanOrEqual(card.getBoundingClientRect().right);
	});
});

// At 320px the test browser draws the placeholder one fact line taller than the stack does, so that width is read by the stack's evidence (reads.ts section 14).
describe.each(WIDTHS.filter((width) => width > 320))('the record while it loads, at %ipx', (width) => {
	const header = {
		...(typical.props!.data as Record<string, unknown>),
		clientName: 'Millie',
		clientDisplayName: 'Millie Boyd',
		status: 'active',
		dueDate: daysFromNow(21),
		onCallWindow: { from: daysFromNow(-7), to: daysFromNow(35) },
		birthOutcome: undefined,
		pregnancyEndedOn: undefined,
		doulas: [
			{ staffId: 'staff-1', name: 'Priya Raman', openVisits: 0 },
			{ staffId: 'staff-2', name: 'Bethany Kroll', openVisits: 0 }
		]
	};

	it('holds the height of the header it becomes', async () => {
		await testPage.viewport(width, 900);
		apiFetchWithSession.mockImplementation(async (path: string) => {
			if (/\/engagements\/engagement-1$/.test(path)) return jsonResponse(header);
			const response = typical.respond!(path) ?? jsonResponse({ message: 'Not available.' }, 403);
			if (!/\/clients\/[^/]+$/.test(path)) return response;
			return jsonResponse({ ...((await response.json()) as object), phone: '5855550142' });
		});
		rememberRecordNames([{ engagementId: pageState.params.engagementId, name: header.clientDisplayName }]);
		const listStart = () => document.querySelector('aside')!.getBoundingClientRect().top;

		const loading = await render(Route, { data: { read: new Promise(() => {}), session } } as never);
		await expect.element(testPage.getByRole('heading', { level: 1 })).toBeVisible();
		await document.fonts.ready;
		const whileLoading = listStart();
		await loading.unmount();

		await render(Route, { data: { read: Promise.resolve({ isLoaded: true, value: header }), session } } as never);
		await expect.element(testPage.getByRole('complementary', { name: 'Facts' }).getByRole('link').first()).toBeVisible();
		await vi.waitFor(() => expect(testPage.getByRole('status').filter({ hasText: /^Loading/ }).elements()).toHaveLength(0));

		await document.fonts.ready;
		expect(Math.abs(listStart() - whileLoading)).toBeLessThanOrEqual(4);
	});
});
