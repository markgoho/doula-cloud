import { page as testPage } from 'vitest/browser';
import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import InRootLayout from '#testing/InRootLayout.svelte';
import { pageState } from '#testing/routePage.js';
import { toPageState } from '../../../routeFixture.js';
import { data, fixture } from './page.fixture.js';
import ScheduleScreen from './ScheduleScreen.svelte';

vi.mock('$app/state', async () => ({ ...(await import('#testing/routePage.js')), updated: { current: false, check: vi.fn() } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidate: vi.fn(), beforeNavigate: vi.fn(), afterNavigate: vi.fn() }));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('#lib/startServiceWorker.js', () => ({ startServiceWorker: vi.fn() }));
vi.mock('#lib/staffVisitRequest.js', async (original) => ({
	...(await original<typeof import('#lib/staffVisitRequest.js')>()),
	loadVisitRequests: vi.fn().mockResolvedValue([])
}));
Object.assign(pageState, toPageState(fixture));

// This file never registers the layout elements itself: the root layout does,
// and doing it after the page had measured its width is what made a wide
// Schedule open on the list whenever the Visits landed first (#4661).
it('opens on the month in a wide window when the Visits are there before the first measure', async () => {
	await testPage.viewport(1440, 900);
	expect(customElements.get('center-l')).toBeUndefined();

	await render(InRootLayout, { props: { component: ScheduleScreen, props: { data } } });

	await expect.element(testPage.getByRole('link', { name: 'Month', exact: true })).toHaveAttribute('aria-current', 'page');
	await expect.element(testPage.getByRole('table')).toBeVisible();
});
