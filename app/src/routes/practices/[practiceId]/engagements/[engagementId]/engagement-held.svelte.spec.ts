import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { forgetHeldReads, noteWrite } from '#lib/heldReads.svelte.js';
import { forgetSignal, noteNoSignal, noteSignal } from '#lib/signalState.svelte.js';
import { jsonResponse } from '#lib/testResponse.js';
import { toApiResponder, toPageState } from '../../../../routeFixture.js';
import { detail, fixture, session } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
// jscpd:ignore-start -- the mock setup every route spec carries
import Page from './EngagementScreen.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';
if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), afterNavigate: vi.fn() }));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('#lib/pushRefresh.js', () => ({ subscribeToThreadPushMessages: vi.fn(() => vi.fn()) }));
// jscpd:ignore-end

const respond = toApiResponder(fixture);
const nothingYet = () => new Promise<Response>(() => {});

function skeletons() {
	return testPage.getByRole('status').elements().filter((element) => (element.getAttribute('aria-label') ?? element.textContent).startsWith('Loading'));
}

async function visit() {
	return render(Page, { data: { ...detail, session: { ...session, roles: ['owner', 'doula'] } } });
}

async function firstVisit() {
	apiFetchWithSession.mockImplementation((path: string) => respond(path));
	const first = await visit();
	await vi.waitFor(() => expect(skeletons()).toHaveLength(0), { timeout: 8000 });
	await first.unmount();
}

describe('the Engagement record on a return visit (#3611)', () => {
	it('draws the panes it last read in the first frame, with no skeleton, while the reads are still out', async () => {
		await firstVisit();
		apiFetchWithSession.mockImplementation(nothingYet);

		await visit();

		expect(skeletons()).toHaveLength(0);
	});

	it('reads every pane again behind them, Messages included', async () => {
		await firstVisit();
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation(nothingYet);

		await visit();

		const paths = apiFetchWithSession.mock.calls.map(([path]) => String(path));
		expect(paths.some((path) => path.endsWith('/messages'))).toBe(true);
		expect(paths.some((path) => path.includes('/visits'))).toBe(true);
	});

	it('asks for the plans, the Contract and the hours a held record did not have yet (#4628)', async () => {
		apiFetchWithSession.mockReset();
		apiFetchWithSession.mockImplementation((path: string) => respond(path));
		const data = { ...detail, session: { ...session, roles: ['owner', 'doula'] } };
		const isAsked = (end: string) => apiFetchWithSession.mock.calls.some(([path]) => String(path).endsWith(end));
		const { rerender } = await render(Page, {
			data: { ...data, hasCarePlan: false, hasBirthPlan: false, hasContract: false, hasHours: false }
		});
		await vi.waitFor(() => expect(skeletons()).toHaveLength(0), { timeout: 8000 });
		expect(isAsked('/plans/care_plan')).toBe(false);

		await rerender({ data: { ...data, hasCarePlan: true, hasBirthPlan: true, hasContract: true, hasHours: true } });

		await vi.waitFor(() => {
			for (const end of ['/plans/care_plan', '/plans/birth_plan', '/contract', '/hours']) expect(isAsked(end)).toBe(true);
		});
	});

	it('never draws one Engagement\'s panes under another', async () => {
		await firstVisit();
		pageState.params = { ...pageState.params, engagementId: 'engagement-2' };
		pageState.url = new URL('https://example.test/practices/practice-1/engagements/engagement-2');
		apiFetchWithSession.mockImplementation(nothingYet);

		await visit();

		expect(skeletons().length).toBeGreaterThan(0);
		Object.assign(pageState, toPageState(fixture));
	});

	it('draws nothing from before a write the person made', async () => {
		await firstVisit();
		noteWrite('/api/practices/practice-1/engagements/engagement-1/contract');
		apiFetchWithSession.mockImplementation(nothingYet);

		await visit();

		expect(skeletons().length).toBeGreaterThan(0);
	});
});

const isBilling = (path: string) => /contract|invoice|payer|superbill|claim|billing/.test(path);
const billing = () => testPage.getByRole('group').filter({ has: testPage.getByRole('heading', { name: 'Billing' }) });

async function setupBillingUnread() {
	forgetHeldReads();
	await testPage.viewport(1280, 900);
	apiFetchWithSession.mockImplementation((path: string) =>
		isBilling(path) ? Promise.reject(new TypeError('Failed to fetch')) : respond(path)
	);
}

describe('the Billing panel (#1931)', () => {
	it('says No signal on every row of a record drawn from the device, and what is there once the signal is back', async () => {
		await setupBillingUnread();
		noteNoSignal(Date.now());
		await visit();

		await expect.element(billing().getByText('No signal').nth(5)).toBeInTheDocument();
		await expect.element(billing().getByText("Couldn't be read")).not.toBeInTheDocument();

		apiFetchWithSession.mockImplementation((path: string) =>
			path.endsWith('/payer-periods') ? Promise.resolve(jsonResponse({ items: [] })) : respond(path)
		);
		noteSignal();
		await expect.element(billing().getByText('Private pay')).toBeVisible();
		await expect.element(billing().getByText('No signal')).not.toBeInTheDocument();
		forgetSignal();
	});

	it('says a read that failed with the signal there could not be read', async () => {
		await setupBillingUnread();
		await visit();

		await expect.element(billing().getByText("Couldn't be read").last()).toBeVisible();
		await expect.element(billing().getByText('No signal')).not.toBeInTheDocument();
	});
});
