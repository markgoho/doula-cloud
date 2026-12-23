// jscpd:ignore-start -- the Clients list specs' shared import list and mocks
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './+page.svelte';
import { toApiResponder, toPageState } from '../../../routeFixture.js';
import { clients, fixture, seedLikeClients, typical } from './page.fixture.js';
import { defined } from '#testing/defined.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

if (!customElements.get('center-l')) registerLayoutPrimitives();

/*
 * The Clients page lays its cards out by the room the column gives them, not
 * by a window (ADR-0024): a card is never wider than its column, a long name
 * wraps instead of pushing the page sideways, and the page reads from 320px.
 * These specs hold that on the fixture's own hostile rows, the typical page and
 * the demo Practice's busiest rows.
 */
const pageState = vi.hoisted(() => ({
	params: {} as Record<string, string>,
	url: new URL('https://example.test/'),
	data: {} as Record<string, unknown>,
	state: {} as { clientsName?: string; clientsPages?: number }
}));
vi.mock('$app/state', () => ({ page: pageState }));
Object.assign(pageState, toPageState(fixture));

vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	invalidate: vi.fn(),
	replaceState: vi.fn(),
	snapshot: vi.fn(),
	beforeNavigate: vi.fn(),
	afterNavigate: vi.fn()
}));

// jscpd:ignore-end
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const practiceId = defined(fixture.params.practiceId);

beforeEach(() => {
	apiFetchWithSession.mockReset();
});

const doulas = [
	{ value: 'staff-kimiko', label: 'Kimiko Nakashima' },
	{ value: 'staff-lena', label: 'Lena Vasquez' }
];

async function renderListScreen(width: number, respond: NonNullable<typeof typical.respond>, hasDoulaChoice = true) {
	apiFetchWithSession.mockImplementation(toApiResponder({ ...fixture, respond }));
	await testPage.viewport(width, 900);
	await render(Page, {
		data: {
			isContractor: false,
			isOwner: true,
			isDoula: true,
			hasOtherDoulas: hasDoulaChoice,
			hasDoulaChoice,
			hasMine: Promise.resolve(true),
			hasAnyClient: Promise.resolve(true),
			doulas: Promise.resolve(doulas),
			everyDoula: Promise.resolve(doulas),
			canChooseDoula: true,
			opensOnMine: false,
			session: { practiceId, staffId: 'staff-1', practiceName: 'Riverside Doula Collective', roles: [], isContractor: false, timezone: 'America/New_York', onCallChangesAt: '08:00' }
		}
	});
	await vi.waitFor(() => expect(document.querySelectorAll('ul.cards li').length).toBeGreaterThan(0));
	await document.fonts.ready;
}

const datasets = [
	['the fixture’s hostile rows', () => jsonResponse({ items: clients, hasMore: false })],
	['typical 14-doula agency data', typical.respond!],
	['the demo Practice’s busiest rows', () => jsonResponse({ items: seedLikeClients, hasMore: false })]
] as const;
const widths = [320, 390, 640, 1024, 1440];

describe('the cards at every width', () => {
	for (const [name, respond] of datasets) {
		for (const width of widths) {
			it(`draw no sideways scroll on ${name} at ${width}px`, async () => {
				await renderListScreen(width, respond);

				expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
				for (const card of document.querySelectorAll('ul.cards > li > *')) {
					const box = card.getBoundingClientRect();
					expect(box.left).toBeGreaterThanOrEqual(0);
					expect(box.right).toBeLessThanOrEqual(document.documentElement.clientWidth);
				}
			});
		}
	}

	it('stack one to a row at 320px and sit side by side where the column has room', async () => {
		await renderListScreen(320, typical.respond!);
		const narrow = new Set([...document.querySelectorAll('ul.cards > li')].map((card) => Math.round(card.getBoundingClientRect().left)));
		expect(narrow.size).toBe(1);
		document.body.replaceChildren();

		await renderListScreen(1440, typical.respond!);
		const wide = new Set([...document.querySelectorAll('ul.cards > li')].map((card) => Math.round(card.getBoundingClientRect().left)));
		expect(wide.size).toBeGreaterThan(1);
	});

	it('wrap a long name inside the card', async () => {
		await renderListScreen(320, () => jsonResponse({ items: clients, hasMore: false }));
		const link = testPage.getByRole('link', { name: defined(clients[0]).name, exact: true }).element();

		expect(link.getBoundingClientRect().right).toBeLessThanOrEqual(link.closest('li')!.getBoundingClientRect().right);
	});

	it('keep the card links at least 44px tall', async () => {
		await renderListScreen(320, typical.respond!);

		for (const card of document.querySelectorAll('ul.cards > li > *')) {
			expect(card.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
		}
	});
});

describe('the pills', () => {
	it('wrap to a second line at 320px and stay inside the page', async () => {
		await renderListScreen(320, typical.respond!);
		const group = testPage.getByRole('group', { name: 'Which Clients' }).element();

		expect(group.getBoundingClientRect().right).toBeLessThanOrEqual(document.documentElement.clientWidth);
		for (const child of group.children) {
			expect(child.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
		}
	});
});
