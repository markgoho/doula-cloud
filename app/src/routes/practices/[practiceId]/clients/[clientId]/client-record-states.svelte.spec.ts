import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import type { ClientDetail, RecordActivityPage } from '#lib/clientDetail.js';
import { gotoWithOutcome } from '#lib/outcome.js';
import { holdChangeFocus } from '#lib/changeFocus.js';
import Page from './+page.svelte';
import { installRecordPage } from './clientRecord.testing.js';
import { apiFetchWithSession, goto, pageState } from '#testing/routePage.js';
import { activityPage, detail as baseDetail, lastActivityPage, notesPage } from './clientRecord.fixture.js';
import { fixture } from './page.fixture.js';

vi.mock('$app/navigation', async () => ({ ...(await import('#testing/routePage.js')), afterNavigate: () => {} }));
vi.mock('#lib/api.js', () => import('#testing/routePage.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));
installRecordPage();

const { practiceId } = fixture.params;
const session = {
	practiceId,
	staffId: 'staff-1',
	practiceName: 'Riverside Doula Collective',
	roles: ['doula'],
	isContractor: false,
	timezone: 'America/New_York'
};

const TOP_BAR = 60;

const underWayAndEnded: Partial<ClientDetail> = {
	engagements: [{ ...baseDetail.engagements[0]!, doulas: [{ id: 'staff-1', name: 'Dana Whitfield' }] }, baseDetail.engagements[2]!],
	requests: { waiting: [], refused: [] }
};

const alma: Partial<ClientDetail> = {
	engagements: [
		{
			engagementId: 'alma-postpartum',
			kind: 'postpartum',
			status: 'intake',
			createdAt: '2026-11-29T15:00:00Z',
			doulas: [{ id: 'staff-2', name: 'Charlene Boateng' }],
			contract: { state: 'sent', draftedAt: '2026-11-29T15:00:00Z', sentAt: '2026-11-30T15:00:00Z' },
			owedCents: 0,
			overdueCents: 0
		},
		{
			engagementId: 'alma-birth',
			kind: 'birth',
			status: 'completed',
			createdAt: '2025-06-01T15:00:00Z',
			endedAt: '2025-12-06T15:00:00Z',
			birthOutcome: 'live_birth',
			pregnancyEndedOn: '2025-11-26',
			doulas: [{ id: 'staff-3', name: 'Aditi Sundaram' }],
			contract: { state: 'signed', draftedAt: '2025-10-01T15:00:00Z', signedAt: '2025-10-17T15:00:00Z' },
			owedCents: 25_000,
			overdueCents: 25_000,
			oldestOverdueDays: 339
		}
	],
	owed: { cents: 25_000, invoiceCount: 1, oldestOverdueDays: 339 },
	requests: { waiting: [], refused: [] }
};

const oneInGoodStanding: Partial<ClientDetail> = {
	engagements: [{ ...baseDetail.engagements[0]!, overdueCents: 0, oldestOverdueDays: undefined, oldestOverdueDueAt: undefined }],
	owed: { cents: 75_000, invoiceCount: 1, oldestOverdueDays: 0 },
	requests: { waiting: [], refused: [] }
};

beforeEach(() => {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	pageState.url = new URL(fixture.url);
});

interface SetupOptions {
	overrides?: Partial<ClientDetail>;
	width?: number;
	height?: number;
	activity?: RecordActivityPage;
	more?: RecordActivityPage;
	detailRead?: Promise<Response>;
	detailError?: Error;
}

async function setupRecord({
	overrides = underWayAndEnded,
	width = 1280,
	height = 800,
	activity = activityPage,
	more = { items: [], hasMore: false },
	detailRead,
	detailError
}: SetupOptions = {}) {
	await testPage.viewport(width, height);
	apiFetchWithSession.mockImplementation((path: string) => {
		if (path === '/api/staff/session') return Promise.resolve(jsonResponse({ staffId: 'staff-1' }));
		if (path.includes('/notes')) return Promise.resolve(jsonResponse(notesPage));
		if (path.includes('/activity?cursor=')) return Promise.resolve(jsonResponse(more));
		if (path.endsWith('/activity')) return Promise.resolve(jsonResponse(activity));
		if (detailError) return Promise.reject(detailError);
		return detailRead ?? Promise.resolve(jsonResponse({ ...baseDetail, ...overrides }));
	});
	pageState.data = { session };
	return render(Page, { data: { isContractor: false, isOwner: false, hasSecondFactor: true, session } });
}

function atSection(id: string) {
	pageState.url = new URL(`${fixture.url}#${id}`);
}

function pendingRead() {
	const { promise, resolve } = Promise.withResolvers<Response>();
	return { promise, land: resolve };
}

const listTop = () => document.querySelector('nav li')!.getBoundingClientRect().top;

const careLinks =() => testPage.getByRole('link', { name: 'Birth', exact: true });
const cardOf = (index: number) => careLinks().nth(index).element().closest('li')!.getBoundingClientRect();

describe('Care cards', () => {
	it('sit side by side where the pane has room, both on the first screen', async () => {
		await setupRecord();
		await expect.element(careLinks().nth(1)).toBeVisible();

		const [first, second] = [cardOf(0), cardOf(1)];

		expect(second.top).toBe(first.top);
		expect(second.left).toBeGreaterThan(first.right);
		expect(Math.max(first.bottom, second.bottom) + TOP_BAR).toBeLessThanOrEqual(800);
	});

	it.each([375, 320])('stack in one column at %ipx, with nothing past the edge', async (width) => {
		atSection('care');
		await setupRecord({ width });
		await expect.element(careLinks().nth(1)).toBeVisible();

		const [first, second] = [cardOf(0), cardOf(1)];

		expect(second.left).toBe(first.left);
		expect(second.top).toBeGreaterThanOrEqual(first.bottom);
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
	});

	it('names the day care began once, and words the money as Owed on the cards and the header', async () => {
		await setupRecord();
		await expect.element(careLinks().nth(1)).toBeVisible();

		expect(testPage.getByText('Jul 31, 2026').elements()).toHaveLength(1);
		await expect.element(testPage.getByText('Birth care is active.')).toBeVisible();
		await expect.element(testPage.getByText('Owes', { exact: true })).not.toBeInTheDocument();
		expect(testPage.getByText('Owed', { exact: true }).elements().length).toBeGreaterThanOrEqual(2);
	});
});

const cardBottoms = () => [...document.querySelectorAll('ul.cards > li')].map((card) => card.getBoundingClientRect().bottom);
const fontSizeOf = (selector: string) => Number(getComputedStyle(document.querySelector(selector)!).fontSize.replace('px', ''));

describe("Alma's record, at 1280 by 800", () => {
	it('ends both cards on the first screen with the overdue chip and the Born line', async () => {
		await setupRecord({ overrides: alma });
		await expect.element(testPage.getByText('339 days overdue').first()).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Postpartum', exact: true }).first()).toBeVisible();

		const bottoms = cardBottoms();
		expect(bottoms).toHaveLength(2);
		expect(Math.max(...bottoms) + TOP_BAR).toBeLessThanOrEqual(800);
	});

	it('says whose the owed figure is in the header, because the care named beside it owes nothing', async () => {
		await setupRecord({ overrides: alma });

		await expect.element(testPage.getByText('on the birth care that ended')).toBeVisible();
		await expect.element(testPage.getByText('$250.00').first()).toBeVisible();
	});

	it('draws the day the birth care ended once, on its card and not in the sentence', async () => {
		await setupRecord({ overrides: alma });
		await expect.element(testPage.getByText('Postpartum care is in intake.')).toBeVisible();

		const sentence = testPage.getByText('Postpartum care is in intake.').element().textContent;
		expect(sentence).toBe('Postpartum care is in intake. The birth care before it ended 11 months earlier.');
		expect(document.querySelector('ul.cards')!.textContent).toContain('Ended Dec 6, 2025');
		expect(document.querySelector('ul.cards')!.textContent).not.toMatch(/weeks postpartum/);
		expect(document.body.textContent.match(/Dec 6, 2025/g)).toHaveLength(1);
	});

	it('words a fact value at one size in the header and on a card', async () => {
		await setupRecord({ overrides: alma });
		await expect.element(testPage.getByText('339 days overdue').first()).toBeVisible();

		expect(fontSizeOf('ul.cards dd')).toBe(fontSizeOf('.status-line dd'));
	});

	it.each([1280, 375, 320])('sets the overdue badge on the owed figure, with room under it, at %ipx', async (width) => {
		await setupRecord({ overrides: alma, width });
		await expect.element(testPage.getByText('339 days overdue').first()).toBeVisible();

		const badge = document.querySelector('.status-line .line > span')!;
		const line = badge.parentElement!;
		const figure = document.createRange();
		figure.selectNodeContents(line.firstChild!);
		const [badgeBox, lineBox, figureBox] = [badge, line, figure].map((part) => part.getBoundingClientRect());
		const below = line.nextElementSibling!.getBoundingClientRect();

		expect(badgeBox.top).toBeGreaterThanOrEqual(lineBox.top);
		expect(badgeBox.bottom).toBeLessThanOrEqual(lineBox.bottom);
		expect(below.top).toBeGreaterThan(badgeBox.bottom);
		if (badgeBox.top < figureBox.bottom) {
			expect(Math.abs((badgeBox.top + badgeBox.bottom) / 2 - (figureBox.top + figureBox.bottom) / 2)).toBeLessThanOrEqual(2);
		}
	});

	it.each([375, 320])('words a fact value at one size in the header and on a card at %ipx', async (width) => {
		atSection('care');
		await setupRecord({ overrides: alma, width });
		await expect.element(testPage.getByText('339 days overdue').first()).toBeVisible();

		expect(fontSizeOf('ul.cards dd')).toBe(fontSizeOf('.status-line dd'));
	});
});

describe('the record while it reads', () => {
	it('draws no act before the Client is read, and holds the section list still when the read lands', async () => {
		const { promise, land } = pendingRead();
		await setupRecord({ overrides: oneInGoodStanding, detailRead: promise });
		await expect.element(testPage.getByRole('link', { name: 'Clients' })).toBeVisible();

		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).not.toBeInTheDocument();
		const before = listTop();

		land(jsonResponse({ ...baseDetail, ...oneInGoodStanding }));
		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).toBeVisible();

		expect(Math.abs(listTop() - before)).toBeLessThanOrEqual(4);
	});
});

describe('the record while it reads, for a header that takes more than one line', () => {
	it.each([
		[
			'an overdue Invoice and two pieces under way',
			{
				engagements: [
					{ ...baseDetail.engagements[0]!, doulas: [{ id: 'staff-1', name: 'Dana Whitfield' }] },
					{ ...baseDetail.engagements[1]!, doulas: [{ id: 'staff-2', name: 'Bethany Kroll' }] }
				],
				requests: { waiting: [], refused: [] }
			}
		],
		["Alma's two pieces, the money on the ended one", alma]
	])('holds the section list still when the read lands: %s', async (_name, overrides) => {
		const { promise, land } = pendingRead();
		await setupRecord({ overrides, detailRead: promise });
		await expect.element(testPage.getByRole('link', { name: 'Clients' })).toBeVisible();
		const before = listTop();

		land(jsonResponse({ ...baseDetail, ...overrides }));
		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).toBeVisible();

		expect(Math.abs(listTop() - before)).toBeLessThanOrEqual(4);
	});

	it('names the tab and draws the header facts while the read is pending', async () => {
		const { promise } = pendingRead();
		await setupRecord({ detailRead: promise });
		await expect.element(testPage.getByRole('link', { name: 'Clients' })).toBeVisible();

		expect(document.title).toBe('Client record — DoulaCloud');
		expect(testPage.getByRole('heading', { level: 1 }).elements()).toHaveLength(0);
		expect(document.querySelectorAll('.pending-facts dt').length).toBeGreaterThanOrEqual(3);
	});
});

describe('a failed read', () => {
	it('keeps a tab title when the service refuses', async () => {
		await setupRecord({ detailRead: Promise.resolve(jsonResponse({}, 500)) });

		await expect.element(testPage.getByText("We could not load this Client's record.")).toBeVisible();
		expect(document.title).toBe('Client record — DoulaCloud');
	});

	it('keeps a tab title when there is no signal', async () => {
		await setupRecord({ detailError: new TypeError('Failed to fetch') });

		await expect.element(testPage.getByText('We could not reach the service. Check your connection and try again.')).toBeVisible();
		expect(document.title).toBe('Client record — DoulaCloud');
	});
});

describe('Activity Load more', () => {
	it('moves focus to the first entry the next page added', async () => {
		atSection('activity');
		await setupRecord({ more: lastActivityPage });
		await testPage.getByRole('button', { name: 'Load more' }).click();

		const added = testPage.getByRole('listitem').filter({ hasText: 'Data erased on request' });
		await expect.element(added).toBeVisible();
		await expect.element(added).toHaveFocus();
	});

	it('leaves focus on the button when the page does not arrive', async () => {
		atSection('activity');
		await setupRecord();
		apiFetchWithSession.mockImplementation((path: string) =>
			Promise.resolve(
				path.includes('/activity?cursor=')
					? jsonResponse({}, 500)
					: jsonResponse(path.includes('/notes') ? notesPage : activityPage)
			)
		);
		await testPage.getByRole('button', { name: 'Load more' }).click();

		await expect.element(testPage.getByRole('button', { name: 'Try again' })).toBeVisible();
		expect(document.activeElement).not.toBe(document.body);
	});
});

describe('coming back from a question page', () => {
	afterEach(() => history.replaceState(undefined, '', location.pathname + location.search));

	it('keeps the outcome line, which takes focus, in view', async () => {
		atSection('details');
		history.replaceState(undefined, '', '#details');
		goto.mockImplementationOnce(async () => {
			await setupRecord();
		});
		await gotoWithOutcome(fixture.url, 'Phone number saved.');

		const message = testPage.getByRole('status').filter({ hasText: 'Phone number saved.' });
		await expect.element(message).toHaveFocus();
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Details' })).toBeVisible();
		await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

		const box = message.element().getBoundingClientRect();
		expect(box.top).toBeGreaterThanOrEqual(0);
		expect(box.bottom).toBeLessThanOrEqual(800);
		expect(testPage.getByRole('heading', { level: 2, name: 'Details' }).element().getBoundingClientRect().top).toBeLessThan(800);
	});

	it('brings the row that was changed into view, with the saved line still holding focus', async () => {
		atSection('details');
		history.replaceState(undefined, '', '#details');
		holdChangeFocus('phone');
		goto.mockImplementationOnce(async () => {
			await setupRecord({ height: 480 });
		});
		await gotoWithOutcome(fixture.url, 'Phone number saved.');

		const message = testPage.getByRole('status').filter({ hasText: 'Phone number saved.' });
		await expect.element(message).toHaveFocus();
		const change = testPage.getByRole('link', { name: 'Change phone number' });
		await expect.element(change).toBeVisible();
		await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

		const box = change.element().getBoundingClientRect();
		expect(box.top).toBeGreaterThanOrEqual(0);
		expect(box.bottom).toBeLessThanOrEqual(480);
		await expect.element(message).toHaveFocus();
	});
});
