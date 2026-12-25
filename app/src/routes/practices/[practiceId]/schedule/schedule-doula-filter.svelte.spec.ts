import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { SvelteURL } from 'svelte/reactivity';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import Page from './ScheduleScreen.svelte';
import { doulaFilter, readers, type Reader } from '../doulaFilterReaders.js';
import { toPageState } from '../../../routeFixture.js';
import { data, fixture } from './page.fixture.js';
import type { SchedulePageData } from './+page.js';
import { pageState } from '#testing/routePage.js';
import { goto } from '$app/navigation';

// jscpd:ignore-start -- the route spec header every route spec repeats over its own fixture
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

if (!customElements.get('center-l')) registerLayoutPrimitives();

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidate: vi.fn(), beforeNavigate: vi.fn(), afterNavigate: vi.fn() }));
vi.mock('#lib/staffVisitRequest.js', async (original) => ({
	...(await original<typeof import('#lib/staffVisitRequest.js')>()),
	loadVisitRequests: vi.fn().mockResolvedValue([])
}));
// jscpd:ignore-end

const schedulePath = `/practices/${fixture.params.practiceId}/schedule`;
const persephone = 'Persephone Vandermeulen-Achterberg, CD(DONA)';

const doulasReadBy = (reader: Reader) => {
	if (reader === 'solo') return data.doulas.slice(0, 1);
	return reader === 'ownerDoula' || reader === 'admin' ? data.doulas : [];
};

beforeEach(async () => {
	await testPage.viewport(1440, 900);
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-12-16T13:00:00Z'));
	vi.mocked(goto).mockReset();
});

afterEach(() => {
	vi.useRealTimers();
});

async function setup(reader: Reader, query = '', read: Partial<SchedulePageData> | 'pending' = {}) {
	pageState.url = new SvelteURL(`https://example.test${schedulePath}${query}`);
	pageState.data = { session: readers[reader] };
	await render(Page, read === 'pending' ? {} : { data: { ...data, doulas: doulasReadBy(reader), ...read } });
	await expect.element(testPage.getByRole('link', { name: 'Month', exact: true })).toBeVisible();
}

// jscpd:ignore-start -- the same questions of three lists, each with its own answers, so a change to one list cannot edit what another promises
describe('the Doula filter on the Schedule (#4120)', () => {
	it.each<[Reader, string[]]>([
		['ownerDoula', ['You', 'Bo Ng']],
		['admin', [persephone, 'Bo Ng']],
		['employed', ['You']]
	])('offers %s its choices in order', async (reader, options) => {
		await setup(reader);

		await vi.waitFor(() => expect(doulaFilter.choices()).toEqual(options));
	});

	it.each<[Reader, string]>([
		['contractor', ''],
		['contractor', '?doula=staff-2'],
		['contractor', '?mine=true'],
		['solo', ''],
		['solo', '?mine=true']
	])('is not drawn for %s at "%s"', async (reader, query) => {
		await setup(reader, query);

		expect(doulaFilter.choices()).toEqual([]);
	});

	it.each<[Reader, string, string]>([
		['ownerDoula', '', ''],
		['ownerDoula', '?mine=true', 'You'],
		['ownerDoula', '?doula=staff-1', 'You'],
		['ownerDoula', '?doula=staff-2', 'Bo Ng'],
		['ownerDoula', '?doula=staff-gone', 'Another Doula'],
		['admin', '?mine=true', ''],
		['admin', '?doula=staff-2', 'Bo Ng'],
		['admin', '?doula=staff-gone', 'Another Doula'],
		['employed', '', ''],
		['employed', '?mine=true', 'You'],
		['employed', '?doula=staff-1', 'You'],
		['employed', '?doula=staff-2', ''],
		['solo', '?doula=staff-1', 'You'],
		['solo', '?doula=staff-gone', 'Another Doula']
	])('says for %s at "%s": "%s"', async (reader, query, said) => {
		await setup(reader, query);

		await vi.waitFor(() => expect(doulaFilter.said()).toBe(said));
	});

	it.each<[Reader, string, string, string]>([
		['ownerDoula', '', 'You', '?mine=true'],
		['ownerDoula', '?mine=true', 'Bo Ng', '?doula=staff-1%2Cstaff-2'],
		['ownerDoula', '?doula=staff-2', 'Bo Ng', ''],
		['ownerDoula', '?view=list&month=2026-12&needsDoula=true&type=birth', 'Bo Ng', '?view=list&month=2026-12&doula=staff-2&needsDoula=true&type=birth'],
		['ownerDoula', '?view=list&doula=staff-2&type=birth&cursor=abc', 'You', '?view=list&doula=staff-2%2Cstaff-1&type=birth'],
		['admin', '', persephone, '?doula=staff-1'],
		['employed', '?view=list&type=birth', 'You', '?view=list&mine=true&type=birth'],
		['employed', '?mine=true', 'You', ''],
		['solo', '?doula=staff-1', 'You', '']
	])('writes for %s from "%s" choosing "%s": "%s"', async (reader, query, chosen, written) => {
		await setup(reader, query);

		await doulaFilter.choose(chosen);

		expect(goto).toHaveBeenCalledExactlyOnceWith(`${schedulePath}${written}`, { reset: false });
	});

	it.each<[Reader, string, string]>([
		['ownerDoula', '', ''],
		['ownerDoula', '?mine=true', 'You'],
		['ownerDoula', '?doula=staff-2', ''],
		['admin', '', '']
	])('is held in place, disabled, for %s at "%s" while the roster is read', async (reader, query, said) => {
		await setup(reader, query, 'pending');

		await expect.element(doulaFilter.select()).toBeDisabled();
		await vi.waitFor(() => expect(doulaFilter.said()).toBe(said));
	});

	it('waits for nothing for an employed Doula, who reads no roster', async () => {
		await setup('employed', '?mine=true', 'pending');

		await vi.waitFor(() => expect(doulaFilter.said()).toBe('You'));
	});

	it.each<[string, string]>([
		['', ''],
		['?mine=true', 'You'],
		['?doula=staff-2', '']
	])('stays, disabled, at "%s" when the roster did not load', async (query, said) => {
		await setup('ownerDoula', query, { doulas: [], isRosterUnavailable: true });

		await expect.element(doulaFilter.select()).toBeDisabled();
		await vi.waitFor(() => expect(doulaFilter.said()).toBe(said));
	});
});
// jscpd:ignore-end
