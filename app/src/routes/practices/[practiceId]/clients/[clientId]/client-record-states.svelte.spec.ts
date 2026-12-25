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
import { defined } from '#testing/defined.js';

vi.mock('$app/navigation', async () => ({ ...(await import('#testing/routePage.js')), afterNavigate: () => {} }));
vi.mock('#lib/api.js', () => import('#testing/routePage.js'));
vi.mock('$app/state', () => import('#testing/routePage.js'));
installRecordPage();

const practiceId = defined(fixture.params.practiceId);
const session = {
	practiceId,
	staffId: 'staff-1',
	practiceName: 'Riverside Doula Collective',
	roles: ['doula'],
	isContractor: false,
	timezone: 'America/New_York',
	onCallChangesAt: '08:00'
};

const TOP_BAR = 60;

const underWayAndEnded: Partial<ClientDetail> = {
	engagements: [{ ...defined(baseDetail.engagements[0]), doulas: [{ name: 'Dana Whitfield' }] }, defined(baseDetail.engagements[2])],
	requests: { waiting: [], refused: [] }
};

const alma: Partial<ClientDetail> = {
	engagements: [
		{
			engagementId: 'alma-postpartum',
			kind: 'postpartum',
			status: 'intake',
			createdAt: '2026-11-29T15:00:00Z',
			doulas: [{ name: 'Charlene Boateng' }],
			contract: { state: 'sent', sentAt: '2026-11-30T15:00:00Z' },
			owedCents: 0,
			overdueCents: 0,
			newMessages: 0
		},
		{
			engagementId: 'alma-birth',
			kind: 'birth',
			status: 'completed',
			createdAt: '2025-06-01T15:00:00Z',
			endedAt: '2025-12-06T15:00:00Z',
			birthOutcome: 'live_birth',
			pregnancyEndedOn: '2025-11-26',
			doulas: [{ name: 'Aditi Sundaram' }],
			contract: { state: 'signed', signedAt: '2025-10-17T15:00:00Z' },
			owedCents: 25_000,
			overdueCents: 25_000,
			oldestOverdueDays: 339,
			newMessages: 0
		}
	],
	owed: { cents: 25_000, overdueCents: 25_000, oldestOverdueDays: 339 },
	requests: { waiting: [], refused: [] }
};

const oneInGoodStanding: Partial<ClientDetail> = {
	engagements: [{ ...defined(baseDetail.engagements[0]), overdueCents: 0, oldestOverdueDays: undefined }],
	owed: { cents: 75_000, overdueCents: 0, oldestOverdueDays: 0 },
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
		if (path.endsWith('/moments')) return Promise.resolve(jsonResponse({ items: [], hasMore: false }));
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

const twoUnderWay: Partial<ClientDetail> = {
	engagements: [
		{ ...defined(baseDetail.engagements[0]), doulas: [{ name: 'Dana Whitfield' }] },
		{ ...defined(baseDetail.engagements[1]), doulas: [{ name: 'Bethany Kroll' }] }
	],
	requests: { waiting: [], refused: [] }
};

const cardNamed = (name: string) => testPage.getByRole('article', { name });
const boxOf = (name: string) => cardNamed(name).element().getBoundingClientRect();
const careTop = () => testPage.getByRole('heading', { level: 2, name: 'Care' }).element().getBoundingClientRect().top;

describe('Care cards', () => {
	it('sit side by side where the page has room, both on the first screen', async () => {
		await setupRecord({ overrides: twoUnderWay });
		await expect.element(cardNamed('Postpartum')).toBeVisible();

		const [birth, postpartum] = [boxOf('Birth'), boxOf('Postpartum')];

		expect(postpartum.top).toBe(birth.top);
		expect(Math.abs(postpartum.left - birth.right)).toBeGreaterThan(0);
		expect(Math.max(birth.bottom, postpartum.bottom) + TOP_BAR).toBeLessThanOrEqual(800);
	});

	it.each([375, 320])('stack in one column at %ipx, with nothing past the edge', async (width) => {
		await setupRecord({ overrides: twoUnderWay, width });
		await expect.element(cardNamed('Postpartum')).toBeVisible();

		const sorted = [boxOf('Postpartum'), boxOf('Birth')].toSorted((a, b) => a.top - b.top);
		const first = defined(sorted[0]);
		const second = defined(sorted[1]);

		expect(second.left).toBe(first.left);
		expect(second.top).toBeGreaterThanOrEqual(first.bottom);
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
	});

	it('puts care that ended in Past, one line, and leaves only what is under way as cards', async () => {
		await setupRecord();
		await expect.element(cardNamed('Birth')).toBeVisible();

		expect(testPage.getByRole('article').elements()).toHaveLength(1);
		await expect.element(testPage.getByRole('heading', { level: 3, name: 'Past' })).toBeVisible();
	});
});

describe("Alma's record, at 1280 by 800", () => {
	it('shows the postpartum card on the first screen and the birth that ended, with its overdue money, in Past', async () => {
		await setupRecord({ overrides: alma });
		await expect.element(cardNamed('Postpartum')).toBeVisible();

		expect(boxOf('Postpartum').bottom + TOP_BAR).toBeLessThanOrEqual(800);
		const past = testPage.getByRole('link', { name: /^Birth/ });
		await expect.element(past).toBeVisible();
		expect(past.element().textContent).toContain('$250.00, 339 days overdue');
		expect(past.element().textContent).not.toMatch(/weeks postpartum/);
	});
});

describe('money that is part late (#4600)', () => {
	it('says the late part with its days, and what is owed in all as its own labeled value', async () => {
		await setupRecord();

		await expect.element(cardNamed('Birth')).toHaveTextContent('$400.00, 12 days overdue');
		await expect.element(testPage.getByText('Owed in all', { exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('definition').filter({ hasText: '$750.00' })).toHaveTextContent(/^\s*\$750\.00\s*$/);
	});

	it('leaves the total out where nothing is late', async () => {
		await setupRecord({ overrides: oneInGoodStanding });

		await expect.element(cardNamed('Birth')).toHaveTextContent('$750.00 owed');
		await expect.element(testPage.getByText('Owed in all')).not.toBeInTheDocument();
	});
});

describe('the record while it reads', () => {
	it('draws no act before the Client is read, and keeps Care where it was when the read lands', async () => {
		const { promise, land } = pendingRead();
		await setupRecord({ overrides: oneInGoodStanding, detailRead: promise });
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Care' })).toBeVisible();

		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).not.toBeInTheDocument();
		const before = careTop();

		land(jsonResponse({ ...baseDetail, ...oneInGoodStanding }));
		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).toBeVisible();

		expect(Math.abs(careTop() - before)).toBeLessThanOrEqual(4);
	});

	it.each([
		['two pieces under way', twoUnderWay],
		["Alma's two pieces, the money on the ended one", alma]
	])('keeps Care where it was when the read lands: %s', async (_name, overrides) => {
		const { promise, land } = pendingRead();
		await setupRecord({ overrides, detailRead: promise });
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Care' })).toBeVisible();
		const before = careTop();

		land(jsonResponse({ ...baseDetail, ...overrides }));
		await expect.element(testPage.getByRole('link', { name: 'Start new work' })).toBeVisible();

		expect(Math.abs(careTop() - before)).toBeLessThanOrEqual(4);
	});

	it('names the tab and draws the page in its own shape while the read is pending', async () => {
		const { promise } = pendingRead();
		await setupRecord({ detailRead: promise });
		await expect.element(testPage.getByRole('heading', { level: 2, name: 'Care' })).toBeVisible();

		expect(document.title).toBe('Client record — DoulaCloud');
		expect(testPage.getByRole('heading', { level: 1 }).elements()).toHaveLength(0);
		await expect.element(testPage.getByRole('heading', { level: 3, name: 'Notes' })).toBeVisible();
		await expect.element(testPage.getByRole('heading', { level: 3, name: 'Practice questions' })).toBeVisible();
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

describe('History Load more, in the Details drawer', () => {
	it('moves focus to the first entry the next page added', async () => {
		atSection('details');
		await setupRecord({ more: lastActivityPage });
		await testPage.getByRole('button', { name: 'Load more' }).click();

		const added = testPage.getByRole('listitem').filter({ hasText: 'Data erased on request' });
		await expect.element(added).toBeVisible();
		await expect.element(added).toHaveFocus();
	});

	it('leaves focus on the button when the page does not arrive', async () => {
		atSection('details');
		await setupRecord();
		await expect.element(testPage.getByRole('button', { name: 'Load more' })).toBeVisible();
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

describe('coming from a Claim that needs telehealth consent (#4071)', () => {
	it('opens Details with focus on the consent', async () => {
		atSection('telehealth-consent');
		await setupRecord();

		await expect.element(testPage.getByRole('region', { name: 'Telehealth consent' })).toHaveFocus();
		await expect.element(testPage.getByText('Spoken, Dec 2, 2026')).toBeVisible();
	});
});

describe('coming from a Claim that needs a written recommendation (#4201)', () => {
	it('opens Details with focus on it', async () => {
		atSection('written-recommendation');
		await setupRecord();

		await expect.element(testPage.getByRole('region', { name: 'Written recommendation' })).toHaveFocus();
		await expect.element(testPage.getByText('F-304918-01')).toBeVisible();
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
		await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });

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
		await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });

		const box = change.element().getBoundingClientRect();
		expect(box.top).toBeGreaterThanOrEqual(0);
		expect(box.bottom).toBeLessThanOrEqual(480);
		await expect.element(message).toHaveFocus();
	});
});
