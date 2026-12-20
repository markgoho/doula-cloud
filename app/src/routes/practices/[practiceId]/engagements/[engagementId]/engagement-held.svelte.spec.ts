import type { ApiFetchWithSession } from '#testing/routePage.js';
import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import { noteWrite } from '#lib/heldReads.svelte.js';
import { toApiResponder, toPageState } from '../../../../routeFixture.js';
import { detail, fixture, session } from './page.fixture.js';
import { pageState } from '#testing/routePage.js';
// jscpd:ignore-start -- the mock setup every route spec carries
import Page from './EngagementScreen.svelte';
if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), afterNavigate: vi.fn() }));
const apiFetchWithSession = vi.hoisted(() => vi.fn<ApiFetchWithSession>());
vi.mock('#lib/api.js', () => ({ apiFetchWithSession }));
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
